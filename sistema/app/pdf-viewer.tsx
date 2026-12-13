"use client";

import { createContext, useContext, useRef, useState, type ReactNode } from "react";

type Document = { href: string; title: string };
const Preview = createContext<((document: Document) => void) | null>(null);

export function PdfViewer({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [document, setDocument] = useState<Document | null>(null);

  function open(document: Document) {
    setDocument(document);
    dialog.current?.showModal();
  }

  const previewUrl = document ? document.href + (document.href.includes("?") ? "&" : "?") + "visualizar=1" : "";
  return <Preview.Provider value={open}>
    {children}
    <dialog className="pdf-dialog" ref={dialog} aria-labelledby="pdf-dialog-title" onClose={() => setDocument(null)}>
      <div className="pdf-dialog-header">
        <h2 id="pdf-dialog-title">{document?.title ?? "Visualizador de PDF"}</h2>
        <div className="pdf-dialog-actions">
          {document && <>
            <a href={previewUrl} target="_blank" rel="noopener noreferrer">Abrir em outra aba</a>
            <a href={document.href}>Baixar PDF</a>
          </>}
          <button className="secondary" type="button" autoFocus onClick={() => dialog.current?.close()}>Fechar</button>
        </div>
      </div>
      {document && <iframe className="pdf-frame" src={previewUrl} title={document.title} />}
    </dialog>
  </Preview.Provider>;
}

export function PdfLink(props: { title: string } & ({ id: number } | { href: string })) {
  const open = useContext(Preview);
  const { title } = props;
  const href = "id" in props ? "/notas/" + props.id : props.href;
  return <a href={href} onClick={event => {
    if (!open || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    open({ href, title });
  }}>{title}</a>;
}
