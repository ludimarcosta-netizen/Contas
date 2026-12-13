"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { createExpense, login } from "./actions";
import { months } from "./format";
import { NfeImport } from "./nfe-import";

export function LoginForm() {
  const [message, action, pending] = useActionState(login, "");
  const [visible, setVisible] = useState(false);
  return <form action={action} className="stack">
    <label>E-mail<input type="email" name="email" autoComplete="username" required maxLength={254} /></label>
    <div className="login-password">
      <label htmlFor="login-password">Senha</label>
      <div>
        <input id="login-password" type={visible ? "text" : "password"} name="password"
          autoComplete="current-password" required maxLength={128} />
        <button type="button" aria-label={visible ? "Ocultar senha" : "Mostrar senha"} aria-controls="login-password"
          onClick={() => setVisible(value => !value)}>
          <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7">
            <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6S2 12 2 12Z" />
            <circle cx="12" cy="12" r="2.5" />
            {visible && <path d="m3 3 18 18" />}
          </svg>
        </button>
      </div>
    </div>
    <Link href="/recuperar-senha">Esqueci minha senha</Link>
    {message && <p role="alert" className="notice">{message}</p>}
    <button disabled={pending}>{pending ? "Entrando…" : "Entrar"}</button>
  </form>;
}

export function ExpenseForm({ creditors, year, managedYears }: { creditors: string[]; year: number; managedYears: number[] }) {
  const [message, action, pending] = useActionState(createExpense, "");
  const [fields, setFields] = useState({
    creditor: "", invoice: "", issued: "", year: String(year), month: "", value: "", description: "",
  });
  const monthFromIssue = managedYears.includes(Number(fields.year));
  const issueMonth = Number(fields.issued.slice(5, 7));
  function bind(name: keyof typeof fields) {
    return {
      name,
      value: fields[name],
      onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
        const value = event.target.value;
        setFields(previous => ({ ...previous, [name]: value,
          ...(name === "issued" && managedYears.includes(Number(value.slice(0, 4))) ? { year: value.slice(0, 4) } : {}),
        }));
      },
    };
  }
  return <form action={action} className="expense-form">
    <NfeImport apply={({ creditor, invoice, issued }) =>
      setFields(previous => ({ ...previous, creditor, invoice, issued,
        ...(managedYears.includes(Number(issued.slice(0, 4))) ? { year: issued.slice(0, 4) } : {}),
      }))} />
    <fieldset className="form-section wide">
      <legend>Dados da nota</legend>
      <label className="wide">Credor<input {...bind("creditor")} list="credores" required minLength={2} maxLength={160} placeholder="Selecione ou informe um novo credor" />
        <datalist id="credores">{creditors.map(name => <option key={name} value={name} />)}</datalist>
      </label>
      <label>Número da nota<input {...bind("invoice")} required maxLength={60} /></label>
      <label>Data de emissão<input {...bind("issued")} type="date" required /></label>
    </fieldset>
    <fieldset className="form-section wide">
      <legend>Dados da despesa</legend>
      <label>Exercício<input {...bind("year")} type="number" min={1900} max={2100} required /></label>
      {monthFromIssue ? <label>Mês de referência<input value={months[issueMonth - 1] ?? ""} placeholder="Definido pela emissão" readOnly />
        <input type="hidden" name="month" value={issueMonth || ""} />
      </label> : <label>Mês de referência<select {...bind("month")} required><option value="" disabled>Selecione</option>
        {months.map((month, i) => <option key={month} value={i + 1}>{month}</option>)}
      </select></label>}
      <label className="wide">Valor custeado com recursos públicos (R$)<input {...bind("value")} inputMode="decimal" required maxLength={12} placeholder="0,00" /></label>
      <label className="wide">Descrição da despesa<textarea {...bind("description")} rows={3} required minLength={3} maxLength={500} /></label>
    </fieldset>
    <fieldset className="form-section wide">
      <legend>Documentos</legend>
      <label className="wide">Nota fiscal (PDF, até 5 MB) *<input type="file" name="pdf" accept="application/pdf,.pdf" required /></label>
      <label className="wide">Recibo ou comprovante bancário (PDF, até 5 MB)
        <input type="file" name="receipt" accept="application/pdf,.pdf" />
        <small>Obrigatório para encerrar a prestação. Você pode anexá-lo depois.</small>
      </label>
      <label className="wide">Anexos opcionais
        <input type="file" name="attachments" multiple />
        <small>Arquivos restritos que acompanham a prestação. Até 5 MB por arquivo e 20 MB por envio.</small>
      </label>
    </fieldset>
    {message && <p role="alert" className="notice wide">{message}</p>}
    <p className="wide">Ao salvar, o lançamento e o PDF da nota fiscal ficam visíveis no portal público.</p>
    <div className="wide"><button disabled={pending}>{pending ? "Salvando…" : "Salvar e publicar"}</button></div>
  </form>;
}
