"use client";

import { useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { signReport } from "./actions";
import { assinarHashSerpro } from "./serpro";

export function PrepareSignatureButton() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending}>
    {pending && <span className="signature-spinner" aria-hidden="true" />}
    {pending ? "Preparando ofício…" : "Preparar para assinar"}
  </button>;
}

export function SignatureForm({ id }: { id: number }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [signed, setSigned] = useState(false);
  const [pending, startTransition] = useTransition();

  function sign(method: "simple" | "certificate") {
    const credential = password;
    setPassword("");
    setMessage("");
    startTransition(async () => {
      try {
        let result = await signReport(id, method === "simple" ? { method, password: credential } : { method: "prepare" });
        if ("hashBase64" in result && result.hashBase64) {
          const cms = await assinarHashSerpro(result.hashBase64);
          result = await signReport(id, { method: "certificate", cms });
        }
        if ("signed" in result && result.signed) {
          setSigned(true);
          router.refresh();
        } else setMessage("error" in result ? result.error : "Não foi possível concluir a assinatura.");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Não foi possível concluir a assinatura.");
      }
    });
  }

  if (signed) return <p role="status">Ofício assinado. O protocolo está sendo enviado ao Tramita.</p>;
  return <section className="signature-panel" aria-label="Assinatura do ofício">
    <h3>Assinar ofício</h3>
    <form className="accounting-fields" onSubmit={event => { event.preventDefault(); sign("simple"); }}>
      <label>Senha da conta pessoal no Tramita
        <input type="password" value={password} maxLength={128} required autoComplete="off"
          onChange={event => setPassword(event.target.value)} />
      </label>
      <div className="signature-actions">
        <button type="submit" disabled={pending}>Assinar com senha</button>
        <button type="button" className="secondary" disabled={pending} onClick={() => sign("certificate")}>Assinar com certificado digital</button>
      </div>
    </form>
    <p>Para usar e-CPF, abra o Assinador Serpro no computador.</p>
    {pending && <p role="status">Validando a assinatura…</p>}
    {message && <p role="alert">{message}</p>}
  </section>;
}
