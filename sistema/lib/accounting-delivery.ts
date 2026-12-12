import { tramitaRequest } from "./tramita";
import { zipSync } from "fflate";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { accountingPeriod, money } from "../app/format";
import { database } from "./database.mjs";
import type { ReportExpense } from "./accounting";

type Snapshot = {
  account: string; entity: string; representative: string; year: number; month: number; endMonth?: number;
  object: string; agreement: string; transfer: number | null; authorization: string | null;
  expenses: ReportExpense[];
};
type Job = { id: number; entity_id: number; event_id: string; payload: string; archive: Uint8Array | null };

async function introduction() {
  const response = await fetch(new URL("/api/chat", process.env.ACCOUNTING_OLLAMA_URL), {
    method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error",
    body: JSON.stringify({
      model: process.env.ACCOUNTING_OLLAMA_MODEL || "qwen3:8b", stream: false, think: false,
      messages: [{ role: "user", content: "Redija em português um único parágrafo curto e formal para encaminhar uma prestação de contas de convênio à prefeitura. Informe que os documentos seguem anexos. Os dados do convênio serão preenchidos em outra seção. Responda apenas com o parágrafo, sem datas, números, nomes, valores, saudações, títulos, campos em branco ou declarações de regularidade." }],
      options: { temperature: 0.2, num_predict: 180 },
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new Error("ollama");
  const data = await response.json();
  const text = typeof data.message?.content === "string" && data.message.content.trim();
  if (!text || text.length > 1000 || /\d/.test(text)) throw new Error("ollama");
  return text;
}

async function makeLetter(snapshot: Snapshot, month: string, closedAt: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Ofício de encaminhamento da prestação de contas");
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let page = pdf.addPage();
  let y = 785;
  function paragraph(text: string, title = false) {
    const style = title ? bold : font;
    const size = title ? 15 : 11;
    // Helvetica uses WinAnsi. Keep the supported characters and replace unsupported glyphs.
    const safe = [...text].map(char => {
      try { style.encodeText(char); return char; } catch { return "?"; }
    }).join("");
    const chars = [...safe];
    let line = "";
    for (const char of [...chars, "\n"]) {
      if (char === "\n" || style.widthOfTextAtSize(line + char, size) > 485) {
        if (y < 55) { page = pdf.addPage(); y = 785; }
        page.drawText(line.trim(), { x: 52, y, size, font: style });
        y -= 16;
        line = "";
      }
      if (char !== "\n") line += char;
    }
    y -= 8;
  }
  paragraph("Ofício de encaminhamento", true);
  paragraph("À Prefeitura Municipal de Chapadão do Céu");
  paragraph("Assunto: Prestação de contas de convênio");
  paragraph(await introduction());
  paragraph(`Entidade: ${snapshot.entity}\nCompetência: ${month}\nEncerramento: ${closedAt.slice(0, 10).split("-").reverse().join("/")}\nObjeto: ${snapshot.object}`);
  if (snapshot.agreement) paragraph(`Termo de convênio: ${snapshot.agreement}`);
  if (snapshot.authorization) paragraph(`Ato autorizativo: ${snapshot.authorization}`);
  if (snapshot.transfer !== null) paragraph(`Valor repassado no exercício: ${money(snapshot.transfer)}`);
  paragraph(`Despesas da competência: ${money(snapshot.expenses.reduce((sum, item) => sum + item.cents, 0))}`);
  paragraph(`Responsável pelo envio: ${snapshot.representative}`);
  paragraph("Relação de despesas", true);
  for (const item of snapshot.expenses) paragraph(`${item.id} | ${item.creditor} | Documento ${item.invoice} | ${money(item.cents)}`);
  return pdf.save();
}

async function deliver(job: Job) {
  const db = database();
  const snapshot: Snapshot = JSON.parse(job.payload);
  const endMonth = snapshot.endMonth ?? snapshot.month;
  const month = accountingPeriod(snapshot.year, snapshot.month, endMonth);
  let archive = job.archive;
  if (!archive) {
    const row = db.prepare("SELECT closed_at, supporting_pdf FROM accounting_reports WHERE id = ?").get(job.id) as { closed_at: string; supporting_pdf: Uint8Array | null };
    const letter = await makeLetter(snapshot, month, row.closed_at);
    const files: Record<string, Uint8Array> = { "oficio-e-relacao-de-despesas.pdf": letter };
    if (row.supporting_pdf) files["documentacao-complementar.pdf"] = row.supporting_pdf;
    const rows = db.prepare(`SELECT x.id, x.pdf, p.pdf AS receipt FROM expenses x
      JOIN accounting_receipts p ON p.expense_id = x.id WHERE x.entity_id = ? AND x.year = ?
      AND x.month BETWEEN ? AND ? AND x.status = 'published' ORDER BY x.id`).all(job.entity_id, snapshot.year, snapshot.month, endMonth) as
      { id: number; pdf: Uint8Array; receipt: Uint8Array }[];
    for (const item of rows) {
      files[`despesas/${item.id}-documento.pdf`] = item.pdf;
      files[`despesas/${item.id}-comprovante-bancario.pdf`] = item.receipt;
    }
    archive = zipSync(files, { level: 0 });
    db.prepare("UPDATE accounting_reports SET letter = ?, archive = ? WHERE id = ?").run(letter, archive, job.id);
  }

  const response = await tramitaRequest("/prestacoes", job.event_id, {
    account: snapshot.account, period: month, object: snapshot.object, agreement: snapshot.agreement,
    authorization: snapshot.authorization, archive: Buffer.from(archive).toString("base64"),
  });
  if (!response.ok) throw new Error(`tramita-${response.status}`);
  const { protocol } = await response.json();
  if (typeof protocol !== "string" || !/^\d+\/\d{4}$/.test(protocol)) throw new Error("tramita-response");
  db.prepare("UPDATE accounting_reports SET protocol = ?, archive = NULL, error = NULL WHERE id = ?").run(protocol, job.id);
}

let working = false;
export async function processAccountingDelivery() {
  if (working || !process.env.ACCOUNTING_OLLAMA_URL || !process.env.ACCOUNTING_TRAMITA_URL ||
    (process.env.ACCOUNTING_TRAMITA_SECRET?.length ?? 0) < 32) return;
  working = true;
  try {
    const db = database();
    const job = db.prepare(`UPDATE accounting_reports SET attempts = attempts + 1, retry_at = unixepoch() + 300
      WHERE id = (SELECT id FROM accounting_reports WHERE closed_at IS NOT NULL AND protocol IS NULL
        AND delivered_externally = 0 AND payload IS NOT NULL AND retry_at <= unixepoch() AND attempts < 8 ORDER BY id LIMIT 1)
      RETURNING id, entity_id, event_id, payload, archive`).get() as Job | undefined;
    if (!job) return;
    try {
      await deliver(job);
    } catch (error) {
      const stage = error instanceof Error && /^(ollama|tramita-\d{3}|tramita-response)$/.test(error.message)
        ? error.message : "indisponível";
      db.prepare("UPDATE accounting_reports SET error = ? WHERE id = ?").run(stage, job.id);
    }
  } finally {
    working = false;
  }
}
