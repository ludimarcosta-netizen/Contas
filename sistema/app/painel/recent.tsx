import Link from "next/link";
import { PdfLink } from "../pdf-viewer";
import { expenseQuery, expenseStatuses, panelUrl, type ExpenseFilters } from "../../lib/expense-filters";
import { ExpenseFilterForm } from "./expense-filters";
import type { Expense } from "../../lib/expenses";
import { addExpenseAttachments, addExpenseReceipt, replaceExpenseAttachment, replaceExpenseDocument, updateStatus } from "../actions";
import { documentLabels, formatDate, money, months } from "../format";

export function RecentExpenses({ expenses, attachments, expanded, page, pages, total, filters, years }: {
  expenses: (Expense & { has_receipt: number; can_edit: number })[];
  attachments: { id: number; expense_id: number; name: string }[];
  expanded: number;
  page: number;
  pages: number;
  total: number;
  filters: ExpenseFilters;
  years: number[];
}) {
  const filterKey = expenseQuery(filters).toString();
  const currentView = expenseQuery(filters, page).toString();
  return <section className="panel recent-panel">
    <div className="recent-list-header">
      <h2>Lançamentos recentes</h2>
      {pages > 1 && <nav className="recent-pagination" aria-label="Paginação dos lançamentos">
        {page > 1 && <Link className="secondary" href={panelUrl(expenseQuery(filters, page - 1))} scroll={false} aria-label="Página anterior">‹</Link>}
        <span aria-live="polite">{page} de {pages}</span>
        {page < pages && <Link className="secondary" href={panelUrl(expenseQuery(filters, page + 1))} scroll={false} aria-label="Próxima página">›</Link>}
      </nav>}
    </div>
    <ExpenseFilterForm key={filterKey} filters={filters} years={years} />
    {filterKey && <p aria-live="polite" className="recent-filter-count">{total === 1 ? "1 lançamento encontrado" : `${total} lançamentos encontrados`}</p>}
    {!expenses.length && <p className="empty">{filterKey ? "Nenhum lançamento corresponde aos filtros." : "Nenhuma despesa cadastrada."}</p>}
    {expenses.map(row => <details className="recent-item" key={row.id} id={`lancamento-${row.id}`} open={row.id === expanded}>
      <summary>
        <span className="recent-heading"><span>{row.creditor} · {row.document_type === "invoice" ? "NF" : documentLabels[row.document_type]} {row.invoice}</span>
          <small>{months[row.month - 1]}/{row.year} · {money(row.cents)}</small>
        </span>
        <span className="expense-status" data-state={row.status}>{expenseStatuses[row.status]}</span>
      </summary>
      <div className="entry-body">
        <p>{row.description}</p>
        <p>Emissão em {formatDate(row.issued)}</p>
        <PdfLink id={row.id} title={"Visualizar " + documentLabels[row.document_type].toLowerCase() + " para revisão (PDF)"} />
        {Boolean(row.can_edit) && <details>
          <summary>Substituir documento do lançamento</summary>
          <form className="stack" action={replaceExpenseDocument.bind(null, row.id, currentView)}>
            <label>Novo documento (PDF, até 5 MB)<input type="file" name="pdf" accept="application/pdf,.pdf" required /></label>
            {row.status === "published" && <p>O novo PDF fica visível no portal público.</p>}
            <button className="secondary">Salvar novo documento</button>
          </form>
        </details>}
        {Boolean(row.has_receipt) && <p><PdfLink href={`/painel/prestacoes/arquivos/${row.id}?tipo=comprovante`} title="Visualizar recibo ou comprovante bancário (PDF)" /></p>}
        {Boolean(row.can_edit) && <form className="stack" action={addExpenseReceipt.bind(null, row.id, currentView)}>
          <label>Recibo ou comprovante bancário (PDF, até 5 MB)<input type="file" name="receipt" accept="application/pdf,.pdf" required /></label>
          <button className="secondary">{row.has_receipt ? "Substituir recibo" : "Salvar recibo"}</button>
        </form>}
        <ul className="entries">{attachments.filter(file => file.expense_id === row.id).map(file =>
          <li key={file.id}><div>
            <a href={`/painel/lancamentos/anexos/${file.id}`}>{file.name}</a>
            {Boolean(row.can_edit) && <details>
              <summary>Substituir anexo</summary>
              <form className="stack" action={replaceExpenseAttachment.bind(null, row.id, file.id, currentView)}>
                <label>Novo arquivo<input type="file" name="attachments" required /></label>
                <button className="secondary">Salvar novo anexo</button>
              </form>
            </details>}
          </div></li>)}</ul>
        {Boolean(row.can_edit) && <form className="stack" action={addExpenseAttachments.bind(null, row.id, currentView)}>
          <label>Adicionar anexos <input type="file" name="attachments" multiple required /></label>
          <button className="secondary">Salvar anexos</button>
        </form>}
        {row.status === "draft" && Boolean(row.can_edit) && <form className="stack" action={updateStatus.bind(null, row.id, true, currentView)}>
          <label className="check"><input name="reviewed" type="checkbox" required /> Revisei os dados e o PDF e confirmei que podem ser divulgados.</label>
          <button>Publicar despesa</button>
        </form>}
        {Boolean(row.can_edit) && <details>
          <summary>Remover lançamento</summary>
          <form className="stack" action={updateStatus.bind(null, row.id, false, currentView)}>
            <label>Motivo da remoção<input name="reason" required minLength={5} maxLength={500} /></label>
            <label className="check"><input name="confirmRemoval" type="checkbox" required /> Confirmo a remoção deste lançamento.</label>
            <button className="secondary">Confirmar remoção</button>
          </form>
        </details>}
      </div>
    </details>)}
  </section>;
}
