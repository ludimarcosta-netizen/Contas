"use server";

import { randomUUID } from "node:crypto";
import { tramitaRequest } from "../../../lib/tramita";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAccount, requireAdmin } from "../../../lib/auth";
import { accountingReports, closeReport, closeYear, letterDetails, openReport, openYear, reportExpenses, saveReceipt, tramitaAccount } from "../../../lib/accounting";
import { database } from "../../../lib/database.mjs";
import { readPdf } from "../../../lib/expenses";
import { accountingCompany, suggestLetterText } from "../../../lib/accounting-delivery";
import { entityLogoRevision } from "../../../lib/logos";
import { letterContent, letterContentSchema } from "../../../lib/letter-content";
import { entityStationery } from "../../../lib/stationery";
import { accountingPeriod } from "../../format";

const yearInput = z.coerce.number().int().min(1900).max(2100);
const idInput = z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER);
const feedback = (key: string, id?: number) => redirect(`/painel/prestacoes?retorno=${key}${id ? `#prestacao-${id}` : ""}`);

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

export async function reviewLetter(id: number) {
  const user = await requireAccount();
  if (!idInput.safeParse(id).success) return null;
  const report = accountingReports(user.entity_id).find(report => report.id === id && !report.closed_at);
  if (!report) return null;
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
      (process.env.ACCOUNTING_TRAMITA_SECRET?.length ?? 0) < 32) return feedback("integracao", id);
  feedback(closeReport(user, id, content.data) ?? "encerrada", id);
}

export async function retryReport(id: number) {
  const user = await requireAccount();
  if (!idInput.safeParse(id).success) return feedback("invalido");
  database().prepare(`UPDATE accounting_reports SET attempts = 0, retry_at = 0
    WHERE id = ? AND entity_id = ? AND attempts >= 8 AND delivered_externally = 0 AND protocol IS NULL AND closed_at IS NOT NULL`)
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
