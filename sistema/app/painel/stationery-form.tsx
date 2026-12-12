"use client";

import { useActionState, useId, useRef, useState, useTransition, type ReactNode } from "react";
import type { Stationery } from "../../lib/stationery";
import { loadTramitaStationery, updateStationery } from "./stationery-action";

export function EntityEditor({ saved, children }: { saved: Stationery | null; children: ReactNode }) {
  const [defaults, setDefaults] = useState<Stationery | null>(null);
  const [description, setDescription] = useState("");
  const [pending, startTransition] = useTransition();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const stationery = saved ?? defaults;
  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => {
      dialog.current?.showModal();
      if (saved || defaults || pending) return;
      startTransition(async () => {
        try {
          const result = await loadTramitaStationery();
          setDescription(result ? `Cadastro vinculado no Tramita: ${result.name}` : "Vincule a entidade ao Tramita para preencher os dados automaticamente.");
          setDefaults(result?.stationery ?? { header: "", footer: "" });
        } catch {
          setDescription("Não foi possível consultar o Tramita. Feche e reabra a edição para tentar novamente.");
        }
      });
    }}>Editar entidade</button>
    <dialog ref={dialog} className="entity-dialog workspace-entity-dialog" aria-labelledby={title}>
      <header className="entity-dialog-header">
        <h2 id={title}>Editar entidade</h2>
        <button className="secondary" type="button" onClick={() => dialog.current?.close()}>Fechar</button>
      </header>
      <div className="entity-dialog-content workspace-entity-content">
        {children}
        <div>
          {pending && <p role="status">Carregando dados do Tramita…</p>}
          {!pending && description && <p className="entity-tramita-description">{description}</p>}
          {stationery && <StationeryForm stationery={stationery} />}
        </div>
      </div>
    </dialog>
  </>;
}

export function StationeryForm({ stationery }: { stationery: Stationery }) {
  const [result, action, pending] = useActionState(updateStationery, null);
  return <form action={action} className="municipal-transfer-form">
    <fieldset className="form-section">
      <legend>Dados do ofício</legend>
      <label className="wide">Dados adicionais do cabeçalho
        <textarea name="header" defaultValue={stationery.header} maxLength={640} rows={3} />
      </label>
      <label className="wide">Dados do rodapé
        <textarea name="footer" defaultValue={stationery.footer} maxLength={640} rows={3} />
      </label>
      {result && <p className="notice wide" role={result.error ? "alert" : "status"}>{result.message}</p>}
      <div className="wide"><button disabled={pending}>{pending ? "Salvando…" : "Salvar cabeçalho e rodapé"}</button></div>
    </fieldset>
  </form>;
}
