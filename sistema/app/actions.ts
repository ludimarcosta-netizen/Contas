"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAccount, signIn, signOut } from "../lib/auth";
import { saveReceipt } from "../lib/accounting";
import { database } from "../lib/database.mjs";
import { panelUrl } from "../lib/expense-filters";
import { insertExpenseAttachments, readExpenseAttachments } from "../lib/expense-attachments";
import { changeStatus, expenseInput, readPdf, replaceExpensePdf, saveExpense, transaction } from "../lib/expenses";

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
  redirect("/painel?feito=lancamento");
}

function expenseFeedback(view: string, result: "feito" | "erro", message: string, id?: number) {
  const query = new URLSearchParams(view);
  query.set(result, message);
  if (id) query.set("lancamento", String(id));
  redirect(panelUrl(query) + (id ? `#lancamento-${id}` : ""));
}

export async function updateStatus(id: number, publish: boolean, view: string, form: FormData) {
  const user = await requireAccount();
  const reason = String(form.get("reason") ?? "").trim();
  if (publish ? form.get("reviewed") !== "on" : form.get("confirmRemoval") !== "on" || reason.length < 5 || reason.length > 500) {
    expenseFeedback(view, "erro", "revisao");
  }
  try {
    if (!changeStatus(user, id, publish, publish ? null : reason)) expenseFeedback(view, "erro", "estado");
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") expenseFeedback(view, "erro", "encerrado");
    throw error;
  }
  expenseFeedback(view, "feito", publish ? "publicado" : "removido");
}

function editableTransaction(view: string, run: () => boolean) {
  try {
    return transaction(run);
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") return expenseFeedback(view, "erro", "encerrado");
    throw error;
  }
}
export async function addExpenseAttachments(id: number, view: string, form: FormData) {
  const user = await requireAccount();
  if (!Number.isSafeInteger(id) || id < 1) return expenseFeedback(view, "erro", "anexos");
  const attachments = await readExpenseAttachments(form);
  if (!attachments?.length) return expenseFeedback(view, "erro", "anexos", id);
  const saved = editableTransaction(view, () => {
    if (!database().prepare("SELECT 1 FROM expenses WHERE id = ? AND entity_id = ? AND status <> 'withdrawn'").get(id, user.entity_id)) return false;
    insertExpenseAttachments(id, user.id, attachments);
    return true;
  });
  expenseFeedback(view, saved ? "feito" : "erro", "anexos", id);
}

export async function addExpenseReceipt(id: number, view: string, form: FormData) {
  const user = await requireAccount();
  if (!Number.isSafeInteger(id) || id < 1) return expenseFeedback(view, "erro", "recibo");
  const receipt = await readPdf(form.get("receipt"));
  const saved = receipt && saveReceipt(user, id, receipt);
  expenseFeedback(view, saved ? "feito" : "erro", "recibo", id);
}
export async function replaceExpenseDocument(id: number, view: string, form: FormData) {
  const user = await requireAccount();
  const pdf = await readPdf(form.get("pdf"));
  if (!pdf || !Number.isSafeInteger(id) || id < 1) return expenseFeedback(view, "erro", "documento", id);
  try {
    if (!replaceExpensePdf(user, id, pdf)) return expenseFeedback(view, "erro", "estado", id);
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") return expenseFeedback(view, "erro", "encerrado", id);
    throw error;
  }
  expenseFeedback(view, "feito", "documento", id);
}

export async function replaceExpenseAttachment(expense: number, attachment: number, view: string, form: FormData) {
  const user = await requireAccount();
  if (![expense, attachment].every(id => Number.isSafeInteger(id) && id > 0)) return expenseFeedback(view, "erro", "anexos");
  const files = await readExpenseAttachments(form);
  if (files?.length !== 1) return expenseFeedback(view, "erro", "anexos", expense);
  const [file] = files;
  const saved = editableTransaction(view, () => {
    const db = database();
    const updated = db.prepare(`UPDATE expense_attachments SET name = ?, content = ?, uploaded_by = ?
      WHERE id = ? AND expense_id = ? AND EXISTS (
        SELECT 1 FROM expenses WHERE id = ? AND entity_id = ? AND status <> 'withdrawn'
      )`).run(file.name, file.content, user.id, attachment, expense, expense, user.entity_id).changes;
    if (!updated) return false;
    db.prepare("INSERT INTO audit(expense_id,user_id,action) VALUES (?,?,'attachment_replaced')").run(expense, user.id);
    return true;
  });
  expenseFeedback(view, saved ? "feito" : "erro", "anexos", expense);
}
