"use client";

import { useRef, useState } from "react";
import { parseNfe, type ImportedInvoice } from "../lib/nfe";
import { formatDate, money } from "./format";

const maxSize = 2 * 1024 * 1024;

export function NfeImport({ apply }: { apply: (invoice: ImportedInvoice) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<
    { kind: "loading" | "applied" } | { kind: "preview"; invoice: ImportedInvoice } | { kind: "error"; message: string } | null
  >(null);

  async function importFile(file: File | undefined) {
    if (!file) return;
    setState({ kind: "loading" });
    try {
      if (file.size > maxSize) throw new Error("Selecione um XML de até 2 MB.");
      const xml = await file.text();
      setState({ kind: "preview", invoice: parseNfe(xml) });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "Falha ao ler o arquivo." });
    }
  }

  return <div className="import-box wide">
    <div className="import-header">
      <div><h3>Importar NF-e</h3><p>Preencha os dados do credor e da nota com o XML.</p></div>
      <input ref={input} type="file" accept=".xml,application/xml,text/xml" hidden
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = "";
          void importFile(file);
        }} />
      <button type="button" className="secondary" disabled={state?.kind === "loading"} onClick={() => input.current?.click()}>
        {state?.kind === "loading" ? "Lendo arquivo…" : "Selecionar XML"}
      </button>
    </div>
    {state?.kind === "error" && <p className="import-feedback" role="alert">{state.message}</p>}
    {state?.kind === "applied" && <p className="import-feedback" role="status">Dados importados. Confira o lançamento e anexe o PDF.</p>}
    {state?.kind === "preview" && <div className="import-preview">
      <dl>
        <div><dt>Emitente</dt><dd>{state.invoice.creditor}</dd></div>
        <div><dt>Número da nota</dt><dd>{state.invoice.invoice}</dd></div>
        <div><dt>Emissão</dt><dd>{formatDate(state.invoice.issued)}</dd></div>
        <div><dt>Total da NF-e</dt><dd>{money(Math.round(Number(state.invoice.total) * 100))}</dd></div>
      </dl>
      <div className="import-actions">
        <button type="button" onClick={() => { apply(state.invoice); setState({ kind: "applied" }); }}>
          Usar dados da nota
        </button>
        <button type="button" className="secondary" onClick={() => setState(null)}>Cancelar</button>
      </div>
    </div>}
  </div>;
}
