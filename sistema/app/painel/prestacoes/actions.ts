"use server";

import { randomUUID } from "node:crypto";
import { tramitaPortalUrl, tramitaRequest } from "../../../lib/tramita";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAccount, requireAdmin } from "../../../lib/auth";
import { accountingReports, closeReport, closeYear, letterDetails, openReport, openYear, reportExpenses, saveReceipt, tramitaAccount } from "../../../lib/accounting";
import { database } from "../../../lib/database.mjs";
import { readPdf, replaceExpensePdf } from "../../../lib/expenses";
import { accountingCompany, suggestLetterText } from "../../../lib/accounting-delivery";
import { entityLogoRevision } from "../../../lib/logos";
import { letterContent, letterContentSchema } from "../../../lib/letter-content";
import { entityStationery } from "../../../lib/stationery";
import { accountingPeriod } from "../../format";
import { PDFDocument } from "pdf-lib";
import { bankStatementLimit } from "../../../lib/accounting-bundle";

const yearInput = z.coerce.number().int().min(1900).max(2100);
const idInput = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const feedback = (key: string, id?: number) => redirect(`/painel/prestacoes?retorno=${key}${id ? `#prestacao-${id}` : ""}`);
const signatureInput = z.discriminatedUnion("method", [
  z.object({ method: z.literal("simple"), password: z.string().min(1).max(128) }),
  z.object({ method: z.literal("prepare") }),
  z.object({ method: z.literal("certificate"), cms: z.base64().max(500_000) }),
]);

export async function signReport(id: number, operation: unknown) {
  const user = await requireAccount();
  const request = signatureInput.safeParse(operation);
  if (!request.success || !idInput.safeParse(id).success) return { error: "Confira os dados da assinatura." };
  const db = database();
  const report = db.prepare(`SELECT r.signature_id, r.event_id, r.tramita_account, u.tramita_signer_id
      FROM accounting_reports r JOIN users u ON u.id = r.closed_by
      WHERE r.id = ? AND r.entity_id = ? AND r.closed_by = ? AND u.active = 1
        AND r.closed_at IS NOT NULL AND r.signature_id IS NOT NULL
        AND r.protocol IS NULL AND r.signature_verification IS NULL
        AND u.tramita_signer_id = json_extract(r.payload, '$.signature.signer')`)
    .get(id, user.entity_id, user.id) as
    { signature_id: string; event_id: string; tramita_account: string; tramita_signer_id: string } | undefined;
  if (!report) return { error: "Este pedido de assinatura pertence ao responsável que encerrou a prestação." };
  let response;
  try {
    response = await tramitaRequest("/assinatura/operacao", randomUUID(), {
      ...request.data, account: report.tramita_account, delivery: report.event_id,
      signature: report.signature_id, signer: report.tramita_signer_id,
    });
  } catch {
    return { error: "O Tramita está indisponível. Tente novamente." };
  }
  if (!response.ok) {
    if (response.status === 429) return { error: "Muitas tentativas de assinatura. Tente novamente em um minuto." };
    return { error: request.data.method === "simple" && (response.status === 401 || response.status === 403)
      ? "Confira a senha da sua conta pessoal no Tramita."
      : "O Tramita não validou a assinatura. Confira sua conta ou seu e-CPF." };
  }
  const result = z.union([
    z.object({ signed: z.literal(true) }),
    z.object({ hashBase64: z.string().regex(/^[A-Za-z0-9+/]{43}=$/) }),
  ]).safeParse(await response.json().catch(() => null));
  if (!result.success) return { error: "Não foi possível ler a resposta de assinatura do Tramita." };
  if ("signed" in result.data) {
    db.prepare("UPDATE accounting_reports SET attempts = 0, retry_at = 0, error = NULL WHERE id = ? AND protocol IS NULL")
      .run(id);
  }
  return result.data;
}

export async function manageYear(form: FormData) {
  const user = await requireAccount();
  const year = yearInput.safeParse(form.get("year"));
  if (!year.success) return feedback("invalido");
  const closing = form.get("operation") === "close";
  const changed = closing ? closeYear(user, year.data) : openYear(user, year.data);
  feedback(changed ? (closing ? "exercicioEncerrado" : "exercicioAberto") : "exercicioPendente");
}

export async function startReport(form: FormData) {
  const user = await requireAccount();
  const input = z.object({
    period: z.string().regex(/^\d{4}-(?:[1-9]|1[0-2])$/),
    object: z.string().trim().min(3).max(400), agreement: z.string().trim().max(100),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return feedback("invalido");
  const { period, object, agreement } = input.data;
  const [year, month] = period.split("-").map(Number);
  if (!yearInput.safeParse(year).success) return feedback("invalido");
  feedback(openReport(user, year, month, object, agreement) ? "aberta" : "estado");
}

export async function uploadReceipt(id: number, expense: number, form: FormData) {
  const user = await requireAccount();
  const pdf = await readPdf(form.get("receipt"));
  if (!pdf || !idInput.safeParse(expense).success || !idInput.safeParse(id).success) return feedback("pdf", id);
  feedback(saveReceipt(user, expense, pdf, id) ? "comprovante" : "estado", id);
}

export async function replaceReportDocument(id: number, expense: number, form: FormData) {
  const user = await requireAccount();
  if (!idInput.safeParse(id).success || !idInput.safeParse(expense).success) return feedback("invalido");
  const pdf = await readPdf(form.get("pdf"));
  if (!pdf) return feedback("documentoInvalido", id);
  let replaced;
  try {
    replaced = replaceExpensePdf(user, expense, pdf, id);
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") return feedback("estado", id);
    throw error;
  }
  feedback(replaced ? "documentoSubstituido" : "estado", id);
}

export async function reviewLetter(id: number) {
  const user = await requireAccount();
  if (!idInput.safeParse(id).success) return null;
  const report = accountingReports(user.entity_id).find(report => report.id === id && !report.closed_at);
  if (!report?.has_statement) return null;
  const { year, month, end_month: endMonth, object, agreement } = report;
  const account = tramitaAccount(user.entity_id);
  const details = letterDetails(user, year, endMonth);
  const total = reportExpenses(user.entity_id, year, month, endMonth)
    .filter(expense => expense.status === "published").reduce((sum, expense) => sum + expense.cents, 0);
  const revision = entityLogoRevision(user.entity_id);
  const [company, text] = await Promise.all([
    account ? accountingCompany(account).catch(() => null) : null,
    suggestLetterText(),
  ]);
  const content = letterContent({
    introduction: text, date: new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }),
    period: accountingPeriod(year, month, endMonth), object, agreement, ...details, total,
  });
  return { company, content, stationery: entityStationery(user.entity_id), entity: user.name,
    logo: revision ? `/logos/${user.entity_id}?v=${revision}` : null };
}

export async function finishReport(id: number, form: FormData) {
  const user = await requireAccount();
  if (!idInput.safeParse(id).success) return feedback("invalido");
  const content = letterContentSchema.safeParse(Object.fromEntries(form));
  if (!content.success || form.get("confirm") !== "on") return feedback("invalido", id);
  if (!process.env.ACCOUNTING_OLLAMA_URL || !process.env.ACCOUNTING_TRAMITA_URL ||
      (process.env.ACCOUNTING_TRAMITA_SECRET?.length ?? 0) < 32 || !tramitaPortalUrl("/")) return feedback("integracao", id);
  const member = database().prepare("SELECT tramita_signer_id FROM users WHERE id = ? AND active = 1")
    .get(user.id) as { tramita_signer_id: string | null } | undefined;
  const idSignatario = member?.tramita_signer_id;
  if (!idSignatario) return feedback("signatario", id);
  let eligible: Response;
  try {
    eligible = await tramitaRequest("/assinatura/elegibilidade", randomUUID(), { id: idSignatario });
  } catch {
    return feedback("integracao", id);
  }
  if (!eligible.ok) return feedback(eligible.status === 404 || eligible.status === 403 ? "signatario" : "integracao", id);
  const signer = z.object({ signer: z.uuid() }).safeParse(await eligible.json().catch(() => null));
  if (!signer.success) return feedback("integracao", id);
  const error = closeReport(user, id, content.data, signer.data.signer);
  if (error) return feedback(error, id);
  redirect(`/painel/prestacoes?retorno=encerrada#assinatura-${id}`);
}

export async function retryReport(id: number) {
  const user = await requireAccount();
  if (!idInput.safeParse(id).success) return feedback("invalido");
  database().prepare(`UPDATE accounting_reports SET attempts = 0, retry_at = 0
    WHERE id = ? AND entity_id = ? AND delivered_externally = 0 AND protocol IS NULL AND closed_at IS NOT NULL
      AND (attempts >= 8 OR (signature_id IS NOT NULL AND signature_verification IS NULL AND error IS NULL))`)
    .run(id, user.entity_id);
  feedback("fila", id);
}

export async function linkTramita(entity: number, form: FormData) {
  const admin = await requireAdmin();
  const cnpj = String(form.get("account") ?? "").replace(/[.\/-]/g, "");
  if (!/^\d{14}$/.test(cnpj) || !idInput.safeParse(entity).success) redirect("/admin?tramita=invalido");
  let value: unknown;
  try {
    const response = await tramitaRequest("/conta", randomUUID(), { cnpj });
    if (response.ok) value = await response.json();
  } catch {
    redirect("/admin?tramita=invalido");
  }
  const account = z.object({ account: z.uuid() }).safeParse(value);
  if (!account.success) redirect("/admin?tramita=invalido");
  const result = database().prepare(`INSERT INTO tramita_accounts(entity_id, account_id, updated_by)
    SELECT id, ?, ? FROM entities WHERE id = ? AND NOT EXISTS
      (SELECT 1 FROM tramita_accounts WHERE account_id = ? AND entity_id <> ?)
    ON CONFLICT(entity_id) DO UPDATE SET account_id = excluded.account_id, updated_by = excluded.updated_by`)
    .run(account.data.account, admin.id, entity, account.data.account, entity);
  redirect(result.changes ? "/admin?tramita=salvo" : "/admin?tramita=duplicado");
}

export async function uploadSupporting(id: number, form: FormData) {
  const user = await requireAccount();
  const pdf = await readPdf(form.get("supporting"));
  if (!pdf || !idInput.safeParse(id).success) return feedback("pdf", id);
  const changed = database().prepare(`UPDATE accounting_reports SET supporting_pdf = ?
    WHERE id = ? AND entity_id = ? AND closed_at IS NULL`).run(pdf, id, user.entity_id).changes;
  feedback(changed ? "complemento" : "estado", id);
}

export async function uploadBankStatement(id: number, form: FormData) {
  const user = await requireAccount();
  if (!idInput.safeParse(id).success) return feedback("invalido");
  const pdf = await readPdf(form.get("statement"), bankStatementLimit);
  if (!pdf) return feedback("extratoInvalido", id);
  let pages: number;
  try {
    pages = (await PDFDocument.load(pdf)).getPageCount();
  } catch {
    return feedback("extratoInvalido", id);
  }
  if (!pages) return feedback("extratoInvalido", id);
  const changed = database().prepare(`UPDATE accounting_reports SET bank_statement = ?
    WHERE id = ? AND entity_id = ? AND closed_at IS NULL`).run(pdf, id, user.entity_id).changes;
  feedback(changed ? "extratoSalvo" : "estado", id);
}
