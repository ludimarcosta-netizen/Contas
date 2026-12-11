"use client";

import { useActionState } from "react";
import { changePassword } from "./actions";

export function ChangePasswordForm() {
  const [message, action, pending] = useActionState(changePassword, "");
  return <form action={action} className="stack">
    <label>Nova senha<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <label>Confirmar nova senha<input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    {message && <p role="alert" className="notice">{message}</p>}
    <button disabled={pending}>{pending ? "Salvando…" : "Alterar senha"}</button>
  </form>;
}
