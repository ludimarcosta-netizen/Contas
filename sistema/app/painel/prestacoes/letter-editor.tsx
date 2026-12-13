"use client";

import { useState, useTransition, type ReactNode } from "react";
import Image from "next/image";
import type { LetterContent } from "../../../lib/letter-content";
import { letterhead } from "../../../lib/letterhead";
import { reviewLetter } from "./actions";

type Letter = NonNullable<Awaited<ReturnType<typeof reviewLetter>>>;
const fields: [keyof LetterContent, string, number, number?][] = [
  ["title", "Título", 160], ["date", "Local e data", 160], ["recipient", "Destinatário", 300],
  ["subject", "Assunto", 300], ["introduction", "Redação do ofício", 2400, 5],
  ["details", "Dados da prestação", 1600, 7], ["total", "Total informado no ofício", 220],
  ["closing", "Despedida", 160], ["representative", "Nome na assinatura", 180], ["position", "Cargo na assinatura", 120],
];

export function LetterEditor({ id, children }: { id: number; children: ReactNode }) {
  const [letter, setLetter] = useState<Letter | null>(null);
  const [content, setContent] = useState<LetterContent | null>(null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  if (!letter || !content) return <div>
    <button className="secondary" type="button" disabled={pending} onClick={() => {
      setMessage("");
      startTransition(async () => {
        try {
          const result = await reviewLetter(id);
          if (result) {
            setContent(result.content);
            setLetter(result);
          } else setMessage("A prestação não está mais aberta.");
        } catch {
          setMessage("Não foi possível abrir a revisão do ofício. Tente novamente.");
        }
      });
    }}>{pending ? "Preparando ofício…" : "Revisar ofício"}</button>
    {message && <p role="status">{message}</p>}
  </div>;

  const { company } = letter;
  const branding = letterhead(company, letter.stationery);
  return <div className="letter-review">
    {!company && <p className="notice">Os dados cadastrais do Tramita serão carregados na geração do PDF.</p>}
    <article className="letter-paper" aria-label="Prévia do ofício">
      <header className="letter-heading">
        {letter.logo && <Image src={letter.logo} alt="" width={72} height={64} unoptimized />}
        <div>
          <strong>{company?.name ?? letter.entity}</strong>
          {branding.header && <p className="letter-body">{branding.header}</p>}
        </div>
      </header>
      {editing ? <div className="letter-fields">{fields.map(([key, label, maxLength, rows]) => <label key={key}>
        {label}
        {rows ? <textarea value={content[key]} maxLength={maxLength} rows={rows}
          onChange={event => setContent({ ...content, [key]: event.target.value })} />
          : <input value={content[key]} maxLength={maxLength}
            onChange={event => setContent({ ...content, [key]: event.target.value })} />}
      </label>)}</div> : <>
        {content.title && <h3>{content.title}</h3>}
        {content.date && <p>{content.date}</p>}
        {content.recipient && <p>{content.recipient}</p>}
        {content.subject && <p><strong>{content.subject}</strong></p>}
        <p className="letter-body letter-introduction">{content.introduction}</p>
        {content.details && <p className="letter-body">{content.details}</p>}
        {content.total && <p><strong>{content.total}</strong></p>}
        <div className="letter-closing">
          {content.closing && <p>{content.closing}</p>}
          <p className="letter-signature"><strong>{content.representative}</strong><br />{content.position}</p>
        </div>
      </>}
      {branding.footer && <footer className="letter-page-footer letter-body">{branding.footer}</footer>}
    </article>
    <button className="secondary" type="button" disabled={editing && !content.introduction.trim()} onClick={() => setEditing(!editing)}>
      {editing ? "Concluir edição" : "Editar ofício"}
    </button>
    {!editing && <>{fields.map(([key]) => <input key={key} type="hidden" name={key} value={content[key]} />)}{children}</>}
  </div>;
}
