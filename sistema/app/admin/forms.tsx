"use client";

import { useActionState, useId, useRef, useState, type ReactNode } from "react";
import { createEntity, createMember, updateEntity, updateMember, updateMunicipalAuthorization, updateMunicipalTransfer } from "./actions";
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
  const [edited, setEdited] = useState<{ title: string; url: string }[]>();
  const firstAddedField = useRef<HTMLInputElement>(null);
  const stored = authorizations.filter(row => String(row.year) === year)
    .map(({ title, url }) => ({ title: title ?? "", url }));
  const emptyDocument = { title: "", url: "" };
  const documents = edited ?? (stored.length ? stored : [emptyDocument]);

  function editDocument(index: number, field: "title" | "url", value: string) {
    setEdited(documents.map((document, current) => current === index ? { ...document, [field]: value } : document));
  }

  return <form action={action} className="municipal-transfer-form">
    <fieldset className="form-section" disabled={pending}>
      <legend>Base legal e origem do recurso</legend>
      <label>Exercício do documento<input type="number" name="year" min={1900} max={2100} required value={year}
        onChange={event => { setYear(event.target.value); setEdited(undefined); }} /></label>
      {documents.map(({ title, url }, index) => <div className="wide stack" key={index}>
        <label>{documents.length === 1 ? "Título do documento" : `Título do documento ${index + 1}`}
          <input ref={index === documents.length - 1 ? firstAddedField : undefined} name="title" maxLength={120}
            value={title} onChange={event => editDocument(index, "title", event.target.value)} /></label>
        <label>{documents.length === 1 ? "Link do documento" : `Link do documento ${index + 1}`}
          <input type="url" name="url" required maxLength={2048} placeholder="https://"
            value={url} onChange={event => editDocument(index, "url", event.target.value)} /></label>
        {documents.length > 1 && <div><button className="secondary" type="button"
          onClick={() => setEdited(documents.filter((_, current) => current !== index))}>
          Remover documento {index + 1}
        </button></div>}
      </div>)}
      <div className="wide"><button className="secondary" type="button"
        onClick={() => {
          setEdited([...documents, emptyDocument]);
          requestAnimationFrame(() => firstAddedField.current?.focus());
        }}>+ Adicionar documento</button></div>
      {result && <p className="notice wide" role={result.error ? "alert" : "status"}>{result.message}</p>}
      <div className="wide"><button disabled={pending}>{pending ? "Salvando…" : documents.length === 1 ? "Salvar documento" : "Salvar documentos"}</button></div>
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

type Member = { id: number; name: string | null; email: string; position: string | null; has_signer: number };

export function EntityAccordion({ id, name, members, children }: {
  id: number;
  name: string;
  members: Member[];
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [editing, setEditing] = useState(false);
  const title = useId();
  return <details className="entity-accordion">
    <summary>
      <span>{name}</span>
      <button type="button" className="secondary entity-edit" aria-haspopup="dialog"
        onClick={event => {
          event.preventDefault();
          setEditing(true);
          dialog.current?.showModal();
        }}>Editar</button>
      <strong>{members.length} responsável(is)</strong>
    </summary>
    {!members.length && <p className="entry-body">Nenhum responsável vinculado.</p>}
    <ul className="entries">{members.map(member => <li key={member.id}>
      <span>{member.name ?? member.email}</span>{member.name && <span>{member.email}</span>}
    </li>)}</ul>
    <dialog className="entity-dialog" ref={dialog} aria-labelledby={title} onClose={() => setEditing(false)}>
      <header className="entity-dialog-header">
        <h2 id={title}>Editar entidade</h2>
        <button className="secondary" type="button" onClick={() => dialog.current?.close()}>Fechar</button>
      </header>
      {editing && <div className="entity-dialog-content">
        <EntityDetailsForm id={id} name={name} />
        <MemberEditor entity={id} members={members} />
        {children}
      </div>}
    </dialog>
  </details>;
}

function EntityDetailsForm({ id, name }: { id: number; name: string }) {
  const [result, action, pending] = useActionState(updateEntity.bind(null, id), null);
  const [editedName, setEditedName] = useState(name);
  return <form action={action} className="stack">
    <label>Nome da entidade<input name="name" value={editedName} onChange={event => setEditedName(event.target.value)}
      required minLength={2} maxLength={160} /></label>
    {result && <p className="notice" role={result.error ? "alert" : "status"}>{result.message}</p>}
    <div><button disabled={pending}>{pending ? "Salvando…" : "Salvar alterações"}</button></div>
  </form>;
}

function MemberEditor({ entity, members }: { entity: number; members: Member[] }) {
  const [selected, setSelected] = useState(members[0]?.id);
  const [reset, setReset] = useState(false);
  const member = members.find(item => item.id === selected);
  const [result, action, pending] = useActionState((previous: Awaited<ReturnType<typeof updateMember>>, form: FormData) =>
    updateMember(entity, Number(form.get("member")), previous, form), {});
  return <section className="stack entity-member">
    <h3>Responsáveis</h3>
    {result.error && <p role="alert" className="notice">{result.error}</p>}
    {result.message && <div role="status" className="notice">
      <strong>{result.message}</strong>
      {result.password && <><p>Entregue esta senha temporária por um canal privado. A senha é exibida uma vez e deve ser trocada no primeiro acesso.</p><code>{result.password}</code></>}
    </div>}
    {members.length ? <label>Responsável vinculado<select value={member?.id ?? ""} disabled={pending}
      onChange={event => { setSelected(Number(event.target.value)); setReset(false); }}>
      <option value="" disabled>Selecione um responsável</option>
      {members.map(item => <option key={item.id} value={item.id}>{item.name ?? item.email} ({item.email})</option>)}
    </select></label> : <p>Cadastre um responsável na Administração geral.</p>}
    {member && <form key={member.id + ":" + member.name + ":" + reset} action={action} className="stack">
      <input type="hidden" name="member" value={member.id} />
      {reset ? <>
        <label className="entity-confirm"><input type="checkbox" name="confirmReset" required /> Confirmo que as sessões atuais serão encerradas.</label>
        <div className="entity-dialog-actions">
          <button name="operation" value="reset" disabled={pending}>Gerar senha temporária</button>
          <button type="button" className="secondary" onClick={() => setReset(false)} disabled={pending}>Cancelar</button>
        </div>
      </> : <>
        <label>Nome do responsável<input name="name" defaultValue={member.name ?? ""} required minLength={2} maxLength={160} /></label>
        <label>E-mail do responsável<input name="email" type="email" defaultValue={member.email} required maxLength={254} /></label>
        <label>Cargo na entidade<input name="position" defaultValue={member.position ?? ""} maxLength={100} placeholder="Ex.: Presidente" /></label>
        <label>CPF para vínculo de assinatura no Tramita<input name="signerCpf" inputMode="numeric" autoComplete="off" maxLength={14} /></label>
        {!!member.has_signer && <label className="entity-confirm"><input type="checkbox" name="unlinkSigner" /> Remover vínculo de assinatura atual</label>}
        <p>Trocar o e-mail substitui o responsável e encerra o acesso da conta anterior.</p>
        <div className="entity-dialog-actions">
          <button disabled={pending}>Salvar responsável</button>
          <button type="button" className="secondary" onClick={() => setReset(true)} disabled={pending}>Redefinir senha</button>
        </div>
      </>}
    </form>}
  </section>;
}
export function MemberForm({ entities }: { entities: { id: number; name: string }[] }) {
  const [result, action, pending] = useActionState(createMember, {});
  if (!entities.length) return <p>Cadastre uma entidade para vincular o primeiro responsável.</p>;
  return <form action={action} className="stack">
    <label>Entidade<select name="entity" required defaultValue=""><option value="" disabled>Selecione</option>
      {entities.map(entity => <option value={entity.id} key={entity.id}>{entity.name}</option>)}
    </select></label>
    <label>Nome do responsável<input name="name" autoComplete="off" required minLength={2} maxLength={160} /></label>
    <label>Cargo na entidade<input name="position" maxLength={100} placeholder="Ex.: Presidente" /></label>
    <label>CPF para vínculo de assinatura no Tramita<input name="signerCpf" inputMode="numeric" autoComplete="off" maxLength={14} /></label>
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
