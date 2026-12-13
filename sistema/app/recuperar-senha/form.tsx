"use client";

import { useActionState, useState } from "react";
import { requestCode, resetPassword } from "./actions";

export function RecoveryForms() {
  const [email, setEmail] = useState("");
  const [requestMessage, request, requesting] = useActionState(requestCode, "");
  const [error, reset, resetting] = useActionState(resetPassword, "");

  return <>
    <form action={request} className="stack">
      <label>E-mail cadastrado<input type="email" name="email" autoComplete="username" required maxLength={254}
        value={email} onChange={event => setEmail(event.target.value)} /></label>
      <button disabled={requesting}>{requesting ? "Solicitando…" : "Enviar código"}</button>
      {requestMessage && <p role="status" className="notice">{requestMessage}</p>}
    </form>
    <form action={reset} className="stack">
      <h2>Redefinir senha</h2>
      <input type="hidden" name="email" value={email} />
      <label>Código de 8 dígitos<input name="code" inputMode="numeric" autoComplete="one-time-code"
        pattern="[0-9]{8}" maxLength={8} required /></label>
      <label>Nova senha<input type="password" name="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      <label>Confirme a nova senha<input type="password" name="confirmation" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      {error && <p role="alert" className="notice">{error}</p>}
      <button disabled={resetting}>{resetting ? "Redefinindo…" : "Redefinir senha"}</button>
    </form>
  </>;
}
