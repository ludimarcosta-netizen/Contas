import Link from "next/link";
import { PdfLink } from "../pdf-viewer";
import type { Expense } from "../../lib/expenses";
import { addExpenseAttachments, addExpenseReceipt, updateStatus } from "../actions";
import { documentLabels, formatDate, money, months } from "../format";

const labels = { draft: "Rascunho", published: "Publicada", withdrawn: "Retirada" };

export function RecentExpenses({ expenses, attachments, expanded, page, pages }: {
  expenses: (Expense & { has_receipt: number; can_upload_receipt: number })[];
  attachments: { id: number; expense_id: number; name: string }[];
  expanded: number;
  page: number;
  pages: number;
}) {
  return <section className="panel recent-panel">
    <div className="recent-list-header">
      <h2>Lançamentos recentes</h2>
      {pages > 1 && <nav className="recent-pagination" aria-label="Paginação dos lançamentos">
        {page > 1 && <Link className="secondary" href={`/painel?pagina=${page - 1}`} scroll={false} aria-label="Página anterior">‹</Link>}
        <span aria-live="polite">{page} de {pages}</span>
        {page < pages && <Link className="secondary" href={`/painel?pagina=${page + 1}`} scroll={false} aria-label="Próxima página">›</Link>}
      </nav>}
    </div>
    {!expenses.length && <p className="empty">Nenhuma despesa cadastrada.</p>}
    {expenses.map(row => <details className="recent-item" key={row.id} id={`lancamento-${row.id}`} open={row.id === expanded}>
      <summary>
        <span className="recent-heading"><span>{row.creditor} · {row.document_type === "invoice" ? "NF" : documentLabels[row.document_type]} {row.invoice}</span>
          <small>{months[row.month - 1]}/{row.year} · {money(row.cents)}</small>
        </span>
        <span className="expense-status" data-state={row.status}>{labels[row.status]}</span>
      </summary>
      <div className="entry-body">
        <p>{row.description}</p>
        <p>Emissão em {formatDate(row.issued)}</p>
        <PdfLink id={row.id} title={"Visualizar " + documentLabels[row.document_type].toLowerCase() + " para revisão (PDF)"} />
        {Boolean(row.has_receipt) && <p><a href={`/painel/prestacoes/arquivos/${row.id}?tipo=comprovante`}>Baixar recibo ou comprovante bancário</a></p>}
        {Boolean(row.can_upload_receipt) && <form className="stack" action={addExpenseReceipt.bind(null, row.id, page)}>
          <label>Recibo ou comprovante bancário (PDF, até 5 MB)<input type="file" name="receipt" accept="application/pdf,.pdf" required /></label>
          <button className="secondary">{row.has_receipt ? "Substituir recibo" : "Salvar recibo"}</button>
        </form>}
        <ul className="entries">{attachments.filter(file => file.expense_id === row.id).map(file =>
          <li key={file.id}><a href={`/painel/lancamentos/anexos/${file.id}`}>{file.name}</a></li>)}</ul>
        <form className="stack" action={addExpenseAttachments.bind(null, row.id, page)}>
          <label>Adicionar anexos <input type="file" name="attachments" multiple required /></label>
          <button className="secondary">Salvar anexos</button>
        </form>
        {row.status === "draft" && <form className="stack" action={updateStatus.bind(null, row.id, true, page)}>
          <label className="check"><input name="reviewed" type="checkbox" required /> Revisei os dados e o PDF e confirmei que podem ser divulgados.</label>
          <button>Publicar despesa</button>
        </form>}
        {row.status === "published" && <form className="stack" action={updateStatus.bind(null, row.id, false, page)}>
          <label>Justificativa da retirada<input name="reason" required minLength={5} maxLength={500} /></label>
          <button className="secondary">Retirar publicação</button>
        </form>}
      </div>
    </details>)}
  </section>;
}
