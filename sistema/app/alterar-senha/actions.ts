"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { replaceTemporaryPassword } from "../../lib/auth";

export async function changePassword(_: string, form: FormData) {
  const password = z.string().min(12).max(128).safeParse(form.get("password"));
  if (!password.success) return "Escolha uma senha com 12 a 128 caracteres.";
  if (password.data !== form.get("confirmation")) return "As senhas devem ser iguais.";
  if (!await replaceTemporaryPassword(password.data)) return "Use uma senha diferente da temporária. Se a sessão expirou, entre novamente.";
  redirect("/entrar?senha=alterada");
}
