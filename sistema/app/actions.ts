"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAccount, signIn, signOut } from "../lib/auth";
import { saveReceipt } from "../lib/accounting";
import { database } from "../lib/database.mjs";
import { insertExpenseAttachments, readExpenseAttachments } from "../lib/expense-attachments";
import { changeStatus, expenseInput, readPdf, saveExpense, transaction } from "../lib/expenses";

export async function login(_: string, form: FormData) {
  const input = z.object({ email: z.email().max(254), password: z.string().min(1).max(128) })
    .safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase(), password: form.get("password") });
  const role = input.success && await signIn(input.data.email, input.data.password);
  if (!role) {
    return "Acesso indisponível. Confira os dados ou aguarde alguns minutos.";
  }
  redirect(role === "admin" ? "/admin" : role === "temporary" ? "/alterar-senha" : "/painel");
}

export async function logout() {
  await signOut();
  redirect("/");
}

export async function createExpense(_: string, form: FormData) {
  const user = await requireAccount();
  const input = expenseInput.safeParse(Object.fromEntries(form));
  if (!input.success) return "Confira os campos. Informe um valor positivo com até duas casas decimais.";
  const pdf = await readPdf(form.get("pdf"));
  if (!pdf) return "Anexe uma nota fiscal em PDF de até 5 MB.";
  const upload = form.get("receipt");
  const suppliedReceipt = upload !== null && upload !== "" && !(upload instanceof File && upload.size === 0);
  const receipt = suppliedReceipt ? await readPdf(upload) : undefined;
  if (suppliedReceipt && !receipt) return "Selecione um recibo ou comprovante bancário em PDF de até 5 MB.";
  const attachments = await readExpenseAttachments(form);
  if (!attachments) return "Os anexos podem ter até 5 MB por arquivo e 20 MB por envio.";
  try {
    const result = saveExpense(user, input.data, pdf, receipt, attachments);
    if (result === "duplicate") return "Já existe um lançamento com esse credor, número e data de emissão.";
    if (result === "issue-year") return "Selecione o exercício correspondente à data de emissão do documento.";
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") return "A prestação ou o exercício já foi encerrado.";
    throw error;
  }
  redirect("/painel?feito=rascunho");
}

export async function updateStatus(id: number, publish: boolean, page: number, form: FormData) {
  const user = await requireAccount();
  const reason = String(form.get("reason") ?? "").trim();
  if (publish ? form.get("reviewed") !== "on" : reason.length < 5 || reason.length > 500) {
    redirect("/painel?erro=revisao&pagina=" + page);
  }
  try {
    if (!changeStatus(user, id, publish, publish ? null : reason)) redirect("/painel?erro=estado&pagina=" + page);
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") redirect("/painel?erro=encerrado&pagina=" + page);
    throw error;
  }
  redirect("/painel?feito=" + (publish ? "publicado" : "retirado") + "&pagina=" + page);
}

export async function addExpenseAttachments(id: number, page: number, form: FormData) {
  const user = await requireAccount();
  if (!Number.isSafeInteger(id) || id < 1) redirect("/painel?erro=anexos");
  const attachments = await readExpenseAttachments(form);
  if (!attachments?.length) redirect("/painel?erro=anexos&pagina=" + page + "&lancamento=" + id + "#lancamento-" + id);
  const saved = transaction(() => {
    if (!database().prepare("SELECT 1 FROM expenses WHERE id = ? AND entity_id = ?").get(id, user.entity_id)) return false;
    insertExpenseAttachments(id, user.id, attachments);
    return true;
  });
  redirect("/painel?" + (saved ? "feito=anexos" : "erro=anexos") + "&pagina=" + page + "&lancamento=" + id + "#lancamento-" + id);
}

export async function addExpenseReceipt(id: number, page: number, form: FormData) {
  const user = await requireAccount();
  if (!Number.isSafeInteger(id) || id < 1) redirect("/painel?erro=recibo");
  const receipt = await readPdf(form.get("receipt"));
  const saved = receipt && saveReceipt(user, id, receipt);
  redirect("/painel?" + (saved ? "feito=recibo" : "erro=recibo") + "&pagina=" + page + "&lancamento=" + id + "#lancamento-" + id);
}
