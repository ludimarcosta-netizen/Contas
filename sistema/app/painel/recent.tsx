import { PdfLink } from "../pdf-viewer";
import type { Expense } from "../../lib/expenses";
import { updateStatus } from "../actions";
import { documentLabels, formatDate, money, months } from "../format";

const labels = { draft: "Rascunho", published: "Publicada", withdrawn: "Retirada" };

export function RecentExpenses({ expenses }: { expenses: Expense[] }) {
  return <section className="panel recent-panel">
    <h2>Lançamentos recentes</h2>
    {!expenses.length && <p className="empty">Nenhuma despesa cadastrada.</p>}
    {expenses.map(row => <details className="recent-item" key={row.id}>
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
        {row.status === "draft" && <form className="stack" action={updateStatus.bind(null, row.id, true)}>
          <label className="check"><input name="reviewed" type="checkbox" required /> Revisei os dados e o PDF e confirmei que podem ser divulgados.</label>
          <button>Publicar despesa</button>
        </form>}
        {row.status === "published" && <form className="stack" action={updateStatus.bind(null, row.id, false)}>
          <label>Justificativa da retirada<input name="reason" required minLength={5} maxLength={500} /></label>
          <button className="secondary">Retirar publicação</button>
        </form>}
      </div>
    </details>)}
  </section>;
}
