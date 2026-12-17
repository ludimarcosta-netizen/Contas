import { tramitaRequest } from "./tramita";
import { unzipSync, zipSync } from "fflate";
import { z } from "zod";
import { buildAccountingFiles } from "./accounting-pdf";
import { accountingDocuments, appendOriginalDocuments } from "./accounting-documents";
import { accountingBundleLimit, assembleAccountingPdf } from "./accounting-bundle";
import { randomUUID } from "node:crypto";
import { accountingPeriod } from "../app/format";
import { database } from "./database.mjs";
import { entityLogo } from "./logos";
import { buildConferenceIndex } from "./conference";
import { buildConferencePdf, buildInternalNoteSummary } from "./conference-export";
import type { ReportExpense } from "./accounting";
import type { LetterContent } from "./letter-content";
import type { Stationery } from "./stationery";

type Snapshot = {
  account: string; entity: string; representative: string; year: number; month: number; endMonth?: number;
  position?: string | null; accumulated?: number; letterText?: string;
  content?: LetterContent; stationery?: Stationery | null;
  signature?: { signer: string; event: string };
  deliveryFormat?: "pdf";
  object: string; agreement: string; transfer: number | null; authorization: string | null;
  expenses: ReportExpense[];
};
type Job = { id: number; entity_id: number; event_id: string; payload: string; archive: Uint8Array | null;
  signature_id: string | null; signature_verification: string | null; submission_pdf: Uint8Array | null;
  conference_note_summary: string | null; conference_note_pdf: Uint8Array | null };
const letterName = "oficio.pdf";
const legacyLetterName = "oficio-e-relacao-de-despesas.pdf";
const isLetter = (name: string) => name === letterName || name === legacyLetterName;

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
    const row = db.prepare("SELECT closed_at, supporting_pdf, bank_statement FROM accounting_reports WHERE id = ?").get(job.id) as
      { closed_at: string; supporting_pdf: Uint8Array | null; bank_statement: Uint8Array | null };
    if (snapshot.deliveryFormat === "pdf" && !row.bank_statement) throw new Error("extrato");
    const rows = accountingDocuments(job.entity_id, snapshot.year, snapshot.month, endMonth);
    const issuedById = new Map(rows.map(item => [item.id, item.issued]));
    const { letter, relation } = await buildAccountingFiles({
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
    const files: Record<string, Uint8Array> = { [letterName]: letter, "relacao-de-despesas.pdf": relation };
    if (row.bank_statement) files["extrato-bancario.pdf"] = row.bank_statement;
    appendOriginalDocuments(files, rows, row.supporting_pdf);
    archive = zipSync(files, { level: 0 });
    db.prepare("UPDATE accounting_reports SET letter = ?, expense_relation = ?, archive = ? WHERE id = ?").run(letter, relation, archive, job.id);
  }

  if (snapshot.signature && !job.signature_verification) {
    if (!job.signature_id) {
      const unsigned = unzipSync(archive, { filter: file => isLetter(file.name) });
      const pdf = unsigned[letterName] ?? unsigned[legacyLetterName];
      if (!pdf) throw new Error("documentos");
      const response = await tramitaRequest("/assinatura", snapshot.signature.event, {
        account: snapshot.account, delivery: job.event_id, signer: snapshot.signature.signer,
        letter: Buffer.from(pdf).toString("base64"),
      });
      if (!response.ok) throw new Error(`tramita-${response.status}`);
      const result = z.object({ signature: z.uuid() }).safeParse(await response.json());
      if (!result.success) throw new Error("tramita-response");
      db.prepare("UPDATE accounting_reports SET signature_id = ?, attempts = 0, retry_at = unixepoch() + 20, error = NULL WHERE id = ?")
        .run(result.data.signature, job.id);
      return;
    }
    const response = await tramitaRequest("/assinatura/estado", randomUUID(), {
      account: snapshot.account, delivery: job.event_id, signature: job.signature_id,
    });
    if (!response.ok) throw new Error(`tramita-${response.status}`);
    const result = z.discriminatedUnion("status", [
      z.object({ status: z.literal("PENDENTE") }),
      z.object({ status: z.literal("ASSINADO"), letter: z.base64().max(5_000_000),
        verification: z.string().regex(/^[0-9A-F]{4}(-[0-9A-F]{4}){3}$/) }),
    ]).safeParse(await response.json());
    if (!result.success) throw new Error("assinatura-indisponivel");
    if (result.data.status === "PENDENTE") {
      db.prepare("UPDATE accounting_reports SET attempts = 0, retry_at = unixepoch() + 20, error = NULL WHERE id = ?").run(job.id);
      return;
    }
    const signed = Buffer.from(result.data.letter, "base64");
    if (signed.subarray(0, 5).toString() !== "%PDF-") throw new Error("tramita-response");
    const files = unzipSync(archive);
    files[files[letterName] ? letterName : legacyLetterName] = signed;
    archive = zipSync(files, { level: 0 });
    db.prepare("UPDATE accounting_reports SET letter = ?, archive = ?, signature_verification = ? WHERE id = ?")
      .run(signed, archive, result.data.verification, job.id);
  }

  let submission = job.submission_pdf;
  if (snapshot.deliveryFormat === "pdf" && !submission) {
    submission = await assembleAccountingPdf(unzipSync(archive), true);
    if (submission.byteLength > accountingBundleLimit) throw new Error("pdf-grande");
    db.prepare("UPDATE accounting_reports SET submission_pdf = ? WHERE id = ?").run(submission, job.id);
  }
  let noteSummary = job.conference_note_summary;
  let notePdf = job.conference_note_pdf;
  if (!noteSummary || !notePdf) {
    const conference = await buildConferenceIndex({
      entityId: job.entity_id,
      year: snapshot.year,
      upToMonth: endMonth,
      includeWithdrawn: true,
    });
    const highlightKey = `report:${job.id}`;
    noteSummary = buildInternalNoteSummary(conference, month, highlightKey);
    notePdf = await buildConferencePdf(conference, { highlightParcelKey: highlightKey, periodLabel: month });
    db.prepare("UPDATE accounting_reports SET conference_note_summary = ?, conference_note_pdf = ? WHERE id = ?")
      .run(noteSummary, notePdf, job.id);
  }
  const response = await tramitaRequest("/prestacoes", job.event_id, {
    account: snapshot.account, period: month, object: snapshot.object, agreement: snapshot.agreement,
    authorization: snapshot.authorization,
    ...(submission ? { pdf: Buffer.from(submission).toString("base64") } : { archive: Buffer.from(archive).toString("base64") }),
    ...(job.signature_id && { signature: job.signature_id }),
    conferenceNote: { summary: noteSummary, pdf: Buffer.from(notePdf).toString("base64") },
  });
  if (!response.ok) throw new Error(`tramita-${response.status}`);
  const { protocol } = await response.json();
  if (typeof protocol !== "string" || !/^\d+\/\d{4}$/.test(protocol)) throw new Error("tramita-response");
  db.prepare("UPDATE accounting_reports SET protocol = ?, archive = NULL, error = NULL WHERE id = ?").run(protocol, job.id);
}

let working = false;
const pendingDelivery = `closed_at IS NOT NULL AND protocol IS NULL
  AND delivered_externally = 0 AND payload IS NOT NULL AND retry_at <= unixepoch() AND attempts < 8`;

export async function processAccountingDelivery() {
  if (working || !process.env.ACCOUNTING_OLLAMA_URL || !process.env.ACCOUNTING_TRAMITA_URL ||
    (process.env.ACCOUNTING_TRAMITA_SECRET?.length ?? 0) < 32) return;
  working = true;
  try {
    const pollStarted = performance.now();
    const db = database();
    const pending = db.prepare(`SELECT id FROM accounting_reports WHERE ${pendingDelivery} ORDER BY id LIMIT 1`)
      .get() as { id: number } | undefined;
    const job = pending && db.prepare(`UPDATE accounting_reports SET attempts = attempts + 1, retry_at = unixepoch() + 300
      WHERE id = ? AND ${pendingDelivery}
      RETURNING id, entity_id, event_id, payload, archive, signature_id, signature_verification, submission_pdf, conference_note_summary, conference_note_pdf`)
      .get(pending.id) as Job | undefined;
    const sqliteMs = Math.round(performance.now() - pollStarted);
    if (sqliteMs >= 100) console.warn(JSON.stringify({ event: "accounting_delivery_poll_slow", sqliteMs }));
    if (!job) return;
    const deliveryStarted = performance.now();
    let status = "ok";
    try {
      await deliver(job);
    } catch (error) {
      status = "failed";
      const stage = error instanceof Error && /^(documentos|extrato|pdf-grande|tramita-\d{3}|tramita-response|tramita-cadastro|assinatura-indisponivel)$/.test(error.message)
        ? error.message : "indisponível";
      db.prepare("UPDATE accounting_reports SET error = ? WHERE id = ?").run(stage, job.id);
    } finally {
      console.info(JSON.stringify({ event: "accounting_delivery_cycle_finished", status, durationMs: Math.round(performance.now() - deliveryStarted) }));
    }
  } finally {
    working = false;
  }
}
