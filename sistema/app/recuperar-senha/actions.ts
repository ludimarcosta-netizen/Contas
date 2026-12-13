"use server";

import { after } from "next/server";
import { redirect } from "next/navigation";
import { z } from "zod";
import { confirmPasswordReset, passwordResetEnabled, requestPasswordReset } from "../../lib/password-reset";

const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export async function requestCode(_: string, form: FormData) {
  if (!passwordResetEnabled()) return "A recuperação por e-mail está indisponível no momento.";
  const email = emailSchema.safeParse(form.get("email"));
  if (!email.success) return "Informe um e-mail válido.";
  after(async () => {
    try {
      await requestPasswordReset(email.data);
    } catch {
      console.error("[password-reset] falha ao processar a solicitação");
    }
  });
  return "Se houver uma conta ativa para esse endereço, você receberá um código por e-mail.";
}

export async function resetPassword(_: string, form: FormData) {
  const input = z.object({
    email: emailSchema, code: z.string().trim().regex(/^\d{8}$/), password: z.string().min(12).max(128),
  }).safeParse(Object.fromEntries(form));
  if (!input.success) return "Informe o e-mail, o código de 8 dígitos e uma senha de 12 a 128 caracteres.";
  if (input.data.password !== form.get("confirmation")) return "As senhas devem ser iguais.";
  if (!confirmPasswordReset(input.data.email, input.data.code, input.data.password)) {
    return "Código inválido ou expirado. Confira os dados ou solicite outro código.";
  }
  redirect("/entrar?senha=alterada");
}
