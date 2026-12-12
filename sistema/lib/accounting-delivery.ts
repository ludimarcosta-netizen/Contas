import { tramitaRequest } from "./tramita";
import { zipSync } from "fflate";
import { z } from "zod";
import { buildAccountingPdf } from "./accounting-pdf";
import { randomUUID } from "node:crypto";
import { accountingPeriod } from "../app/format";
import { database } from "./database.mjs";
import { entityLogo } from "./logos";
import type { ReportExpense } from "./accounting";
import type { LetterContent } from "./letter-content";
import type { Stationery } from "./stationery";

type Snapshot = {
  account: string; entity: string; representative: string; year: number; month: number; endMonth?: number;
  position?: string | null; accumulated?: number; letterText?: string;
  content?: LetterContent; stationery?: Stationery | null;
  object: string; agreement: string; transfer: number | null; authorization: string | null;
  expenses: ReportExpense[];
};
type Job = { id: number; entity_id: number; event_id: string; payload: string; archive: Uint8Array | null };

const companySchema = z.object({
  name: z.string().min(1), cnpj: z.string().regex(/^\d{14}$/),
  endereco: z.string().nullish(), numero: z.string().nullish(), complemento: z.string().nullish(),
  bairro: z.string().nullish(), cidade: z.string().nullish(), uf: z.string().nullish(),
  cep: z.string().nullish(), email: z.string().nullish(), telefone: z.string().nullish(),
});

export async function accountingCompany(account: string) {
  const response = await tramitaRequest("/conta", randomUUID(), { account });
  if (!response.ok) throw new Error(`tramita-${response.status}`);
  const profile = companySchema.safeParse(await response.json());
  if (!profile.success) throw new Error("tramita-cadastro");
  return profile.data;
}

export const defaultLetterText = "Encaminho a prestação de contas do convênio em referência para análise. A relação de despesas e os documentos comprobatórios seguem anexos.";

export async function suggestLetterText() {
  const fallback = defaultLetterText;
  try {
    const response = await fetch(new URL("/api/chat", process.env.ACCOUNTING_OLLAMA_URL), {
      method: "POST", headers: { "Content-Type": "application/json" }, redirect: "error",
      body: JSON.stringify({
        model: process.env.ACCOUNTING_OLLAMA_MODEL || "qwen3:8b", stream: false, think: false,
        messages: [{ role: "user", content: "Redija o corpo de um ofício em português formal em dois parágrafos breves. No primeiro, encaminhe a prestação de contas do convênio para análise pela Prefeitura. No segundo, informe que a relação de despesas e os documentos seguem anexos. Responda somente com o corpo do ofício, sem títulos, saudação, assinatura ou dados inventados." }],
        options: { temperature: 0.1, num_predict: 200 },
      }),
      signal: AbortSignal.timeout(25_000),
    });
    if (!response.ok) return fallback;
    const data = await response.json();
    const text = typeof data.message?.content === "string" ? data.message.content.trim() : "";
    return text.length <= 650 && /presta[çc][ãa]o de contas/i.test(text) && /anex/i.test(text)
      && !/[\d\[\]<>*]/.test(text) && !/solicitad|preench|outra se[çc][ãa]o|regularidade|aprovad|certific|declaro|perfeitamente/i.test(text)
      ? text : fallback;
  } catch {
    return fallback;
  }
}
async function deliver(job: Job) {
  const db = database();
  const snapshot: Snapshot = JSON.parse(job.payload);
  const endMonth = snapshot.endMonth ?? snapshot.month;
  const month = accountingPeriod(snapshot.year, snapshot.month, endMonth);
  let archive = job.archive;
  if (!archive) {
    const company = await accountingCompany(snapshot.account);
    const row = db.prepare("SELECT closed_at, supporting_pdf FROM accounting_reports WHERE id = ?").get(job.id) as
      { closed_at: string; supporting_pdf: Uint8Array | null };
    const rows = db.prepare(`SELECT x.id, x.issued, x.pdf, p.pdf AS receipt FROM expenses x
      JOIN accounting_receipts p ON p.expense_id = x.id WHERE x.entity_id = ? AND x.year = ?
      AND x.month BETWEEN ? AND ? AND x.status = 'published' ORDER BY x.id`).all(job.entity_id, snapshot.year, snapshot.month, endMonth) as
      { id: number; issued: string; pdf: Uint8Array; receipt: Uint8Array }[];
    const issuedById = new Map(rows.map(item => [item.id, item.issued]));
    const letter = await buildAccountingPdf({
      company, logo: entityLogo(job.entity_id)?.content,
      representative: snapshot.representative, position: snapshot.position, accumulated: snapshot.accumulated, period: month, date: row.closed_at.slice(0, 10),
      object: snapshot.object, agreement: snapshot.agreement, authorization: snapshot.authorization,
      transfer: snapshot.transfer, introduction: snapshot.content?.introduction ?? snapshot.letterText ?? await suggestLetterText(),
      content: snapshot.content, stationery: snapshot.stationery,
      expenses: snapshot.expenses.map(item => {
        const issued = issuedById.get(item.id);
        if (!issued) throw new Error("documentos");
        return { ...item, issued };
      }),
    });
    const files: Record<string, Uint8Array> = { "oficio-e-relacao-de-despesas.pdf": letter };
    if (row.supporting_pdf) files["documentacao-complementar.pdf"] = row.supporting_pdf;
    for (const item of rows) {
      files[`despesas/${item.id}-documento.pdf`] = item.pdf;
      files[`despesas/${item.id}-comprovante-bancario.pdf`] = item.receipt;
    }
    const attachments = db.prepare(`SELECT id, expense_id, name, content FROM expense_attachments
      WHERE expense_id IN (SELECT value FROM json_each(?)) ORDER BY expense_id,id`).all(JSON.stringify(rows.map(item => item.id))) as
      { id: number; expense_id: number; name: string; content: Uint8Array }[];
    for (const file of attachments) {
      files[`despesas/${file.expense_id}/anexos/${file.id}-${file.name.replace(/[\\/]/g, "_")}`] = file.content;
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
      const stage = error instanceof Error && /^(documentos|tramita-\d{3}|tramita-response|tramita-cadastro)$/.test(error.message)
        ? error.message : "indisponível";
      db.prepare("UPDATE accounting_reports SET error = ? WHERE id = ?").run(stage, job.id);
    }
  } finally {
    working = false;
  }
}
