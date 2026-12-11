"use client";

import { useActionState } from "react";
import { createEntity, createMember } from "./actions";

export function EntityForm() {
  const [message, action, pending] = useActionState(createEntity, "");
  return <form action={action} className="stack">
    <label>Nome da entidade<input name="name" required minLength={2} maxLength={160} /></label>
    {message && <p className="notice" role="status">{message}</p>}
    <button disabled={pending}>{pending ? "Cadastrando…" : "Cadastrar entidade"}</button>
  </form>;
}

export function MemberForm({ entities }: { entities: { id: number; name: string }[] }) {
  const [result, action, pending] = useActionState(createMember, {});
  if (!entities.length) return <p>Cadastre uma entidade para vincular o primeiro responsável.</p>;
  return <form action={action} className="stack">
    <label>Entidade<select name="entity" required defaultValue=""><option value="" disabled>Selecione</option>
      {entities.map(entity => <option value={entity.id} key={entity.id}>{entity.name}</option>)}
    </select></label>
    <label>Nome do responsável<input name="name" autoComplete="off" required minLength={2} maxLength={160} /></label>
    <label>E-mail do responsável<input name="email" type="email" autoComplete="off" required maxLength={254} /></label>
    {result.error && <p className="notice" role="alert">{result.error}</p>}
    {result.password && <div className="notice" role="status">
      <strong>Responsável cadastrado.</strong>
      <p>Copie a senha inicial e entregue por um canal privado. Ela é exibida apenas agora.</p>
      <code>{result.password}</code>
    </div>}
    <button disabled={pending}>{pending ? "Vinculando…" : "Vincular responsável"}</button>
  </form>;
}
