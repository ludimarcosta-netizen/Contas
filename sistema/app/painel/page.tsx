import Link from "next/link";
import { accountingYears } from "../../lib/accounting";
import { requireAccount } from "../../lib/auth";
import { database } from "../../lib/database.mjs";
import { expenseAttachments } from "../../lib/expense-attachments";
import { internalExpenses } from "../../lib/expenses";
import { entityLogoRevision } from "../../lib/logos";
import { logout } from "../actions";
import { field } from "../format";
import { ExpenseForm } from "../forms";
import { LogoForm } from "../logos/form";
import { RecentExpenses } from "./recent";

const success = new Map([
  ["rascunho", "Rascunho salvo."],
  ["publicado", "Despesa publicada."],
  ["recibo", "Recibo salvo na área restrita."],
  ["anexos", "Anexos salvos na área restrita."],
  ["retirado", "Publicação retirada."],
]);

export default async function Dashboard({ searchParams }: PageProps<"/painel">) {
  const user = await requireAccount();
  const query = await searchParams;
  const { expenses, page, pages } = internalExpenses(user.entity_id, Number(field(query.pagina)));
  const years = accountingYears(user.entity_id).map(row => row.year);
  const creditors = database().prepare("SELECT name FROM creditors WHERE entity_id = ? ORDER BY name").all(user.entity_id) as { name: string }[];
  const message = success.get(field(query.feito));

  return <>
    <section className="workspace-intro results">
      <div><h1>{user.name}</h1><p>Gestão de despesas</p></div>
      <div className="workspace-actions">
        <Link href="/painel/prestacoes">Prestações de contas</Link>
        <Link href={"/?entidade=" + user.entity_id}>Ver página pública</Link>
        <form action={logout}><button className="secondary">Sair</button></form>
      </div>
    </section>
    {message && <p role="status" className="notice">{message}</p>}
    {query.erro && <p role="alert" className="notice">{query.erro === "recibo" ? "Selecione um recibo em PDF de até 5 MB e confira se a prestação ainda está aberta." : query.erro === "anexos" ? "Confira os arquivos. Selecione anexos de até 5 MB cada e 20 MB por envio." : query.erro === "encerrado" ? "A prestação mensal ou o exercício já foi encerrado." : "A ação não foi aplicada. Confira a revisão do PDF, a justificativa ou o estado atual."}</p>}
    <details className="panel workspace-logo">
      <summary>Logo da entidade</summary>
      <LogoForm id={user.entity_id} revision={entityLogoRevision(user.entity_id)} />
    </details>
    <div className="dashboard expense-dashboard">
      <section className="panel"><h2>Novo lançamento</h2><ExpenseForm creditors={creditors.map(row => row.name)} year={new Date().getFullYear()} managedYears={years} /></section>
      <RecentExpenses expenses={expenses} page={page} pages={pages} attachments={expenseAttachments(user.entity_id, expenses.map(expense => expense.id))} expanded={Number(field(query.lancamento))} />
    </div>
  </>;
}
