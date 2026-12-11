"use client";

import { useActionState, useId, useState, type ReactNode } from "react";
import { createEntity, createMember, updateEntity, updateMunicipalAuthorization, updateMunicipalTransfer } from "./actions";
import type { MunicipalAuthorization, MunicipalTransfer } from "../../lib/transfers";

export function MunicipalTransferForm({ id, transfers, currentYear }: {
  id: number;
  transfers: MunicipalTransfer[];
  currentYear: number;
}) {
  const [result, action, pending] = useActionState(updateMunicipalTransfer.bind(null, id), null);
  const [year, setYear] = useState(String(currentYear));
  const [edited, setEdited] = useState<string | undefined>();
  const cents = transfers.find(row => String(row.year) === year)?.cents;
  const stored = cents === undefined ? "" : (cents / 100).toFixed(2).replace(".", ",");

  return <form action={action} className="municipal-transfer-form">
    <fieldset className="form-section">
      <legend>Valor Repassado pelo Município</legend>
      <label>Exercício do repasse<input type="number" name="year" min={1900} max={2100} required value={year}
        onChange={event => { setYear(event.target.value); setEdited(undefined); }} /></label>
      <label>Valor anual (R$)<input name="value" inputMode="decimal" maxLength={14} required placeholder="0,00"
        value={edited ?? stored} onChange={event => setEdited(event.target.value)} /></label>
      {result && <p className="notice wide" role={result.error ? "alert" : "status"}>{result.message}</p>}
      <div className="wide"><button disabled={pending}>{pending ? "Salvando…" : "Salvar repasse"}</button></div>
    </fieldset>
  </form>;
}

export function MunicipalAuthorizationForm({ id, authorizations, currentYear }: {
  id: number;
  authorizations: MunicipalAuthorization[];
  currentYear: number;
}) {
  const [result, action, pending] = useActionState(updateMunicipalAuthorization.bind(null, id), null);
  const [year, setYear] = useState(String(currentYear));
  const [edited, setEdited] = useState<string | undefined>();
  const stored = authorizations.find(row => String(row.year) === year)?.url ?? "";

  return <form action={action} className="municipal-transfer-form">
    <fieldset className="form-section">
      <legend>Lei ou edital autorizativo</legend>
      <label>Exercício do ato<input type="number" name="year" min={1900} max={2100} required value={year}
        onChange={event => { setYear(event.target.value); setEdited(undefined); }} /></label>
      <label className="wide">Link da lei ou do edital<input type="url" name="url" required maxLength={2048}
        placeholder="https://" value={edited ?? stored} onChange={event => setEdited(event.target.value)} /></label>
      {result && <p className="notice wide" role={result.error ? "alert" : "status"}>{result.message}</p>}
      <div className="wide"><button disabled={pending}>{pending ? "Salvando…" : "Salvar link autorizativo"}</button></div>
    </fieldset>
  </form>;
}

export function EntityForm() {
  const [message, action, pending] = useActionState(createEntity, "");
  return <form action={action} className="stack">
    <label>Nome da entidade<input name="name" required minLength={2} maxLength={160} /></label>
    {message && <p className="notice" role="status">{message}</p>}
    <button disabled={pending}>{pending ? "Cadastrando…" : "Cadastrar entidade"}</button>
  </form>;
}

export function EntityAccordion({ id, name, memberCount, children }: {
  id: number;
  name: string;
  memberCount: number;
  children: ReactNode;
}) {
  const [result, action, pending] = useActionState(updateEntity.bind(null, id), null);
  const [editedName, setEditedName] = useState(name);
  const [editing, setEditing] = useState(false);
  const formId = useId();
  return <details className="entity-accordion">
    <summary>
      <span>{name}</span>
      <button type="button" className="secondary entity-edit" aria-expanded={editing} aria-controls={formId}
        onClick={event => {
          event.preventDefault();
          if (!editing) setEditedName(name);
          setEditing(!editing);
        }}>{editing ? "Fechar edição" : "Editar"}</button>
      <strong>{memberCount} responsável(is)</strong>
    </summary>
    {editing && <form id={formId} action={action} className="stack entity-edit-form">
      <label>Nome da entidade<input name="name" value={editedName} onChange={event => setEditedName(event.target.value)}
        autoFocus required minLength={2} maxLength={160} /></label>
      {result && <p className="notice" role={result.error ? "alert" : "status"}>{result.message}</p>}
      <button disabled={pending}>{pending ? "Salvando…" : "Salvar alterações"}</button>
    </form>}
    {children}
  </details>;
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
