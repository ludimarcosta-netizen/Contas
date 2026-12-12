"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAccount, signIn, signOut } from "../lib/auth";
import { changeStatus, expenseInput, readPdf, saveExpense } from "../lib/expenses";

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
  try {
    const result = saveExpense(user, input.data, pdf);
    if (result === "duplicate") return "Já existe um lançamento com esse credor, número e data de emissão.";
    if (result === "issue-year") return "Selecione o exercício correspondente à data de emissão do documento.";
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") return "A prestação ou o exercício já foi encerrado.";
    throw error;
  }
  redirect("/painel?feito=rascunho");
}

export async function updateStatus(id: number, publish: boolean, form: FormData) {
  const user = await requireAccount();
  const reason = String(form.get("reason") ?? "").trim();
  if (publish ? form.get("reviewed") !== "on" : reason.length < 5 || reason.length > 500) {
    redirect("/painel?erro=revisao");
  }
  try {
    if (!changeStatus(user, id, publish, publish ? null : reason)) redirect("/painel?erro=estado");
  } catch (error) {
    if (error instanceof Error && error.message === "ACCOUNTING_CLOSED") redirect("/painel?erro=encerrado");
    throw error;
  }
  redirect("/painel?feito=" + (publish ? "publicado" : "retirado"));
}
