import Link from "next/link";
import { accountingYears } from "../../lib/accounting";
import { requireAccount } from "../../lib/auth";
import { database } from "../../lib/database.mjs";
import { expenseAttachments } from "../../lib/expense-attachments";
import { expenseStatuses, type ExpenseFilters, type ExpenseStatus } from "../../lib/expense-filters";
import { expenseYears, internalExpenses } from "../../lib/expenses";
import { entityLogoRevision } from "../../lib/logos";
import { entityStationery } from "../../lib/stationery";
import { logout } from "../actions";
import { field } from "../format";
import { ExpenseForm } from "../forms";
import { LogoForm } from "../logos/form";
import { RecentExpenses } from "./recent";
import { EntityEditor } from "./stationery-form";

const success = new Map([
  ["lancamento", "Lançamento publicado."],
  ["publicado", "Despesa publicada."],
  ["documento", "Documento substituído."],
  ["recibo", "Recibo salvo na área restrita."],
  ["anexos", "Anexos salvos na área restrita."],
  ["removido", "Lançamento removido."],
]);

export default async function Dashboard({ searchParams }: PageProps<"/painel">) {
  const user = await requireAccount();
  const query = await searchParams;
  const availableYears = expenseYears(user.entity_id);
  const year = Number(field(query.exercicio));
  const month = Number(field(query.mes));
  const status = field(query.situacao);
  const filters: ExpenseFilters = {
    search: field(query.busca),
    year: availableYears.includes(year) ? year : null,
    month: Number.isInteger(month) && month >= 1 && month <= 12 ? month : null,
    status: Object.hasOwn(expenseStatuses, status) ? status as ExpenseStatus : null,
  };
  const { expenses, page, pages, total } = internalExpenses(user.entity_id, filters, Number(field(query.pagina)));
  const years = accountingYears(user.entity_id).map(row => row.year);
  const creditors = database().prepare("SELECT name FROM creditors WHERE entity_id = ? ORDER BY name").all(user.entity_id) as { name: string }[];
  const message = success.get(field(query.feito));

  return <>
    <section className="workspace-intro">
      <div><h1>{user.name}</h1><p>Gestão de despesas</p></div>
      <nav className="workspace-actions" aria-label="Ações da entidade">
        <EntityEditor saved={entityStationery(user.entity_id)}>
          <LogoForm id={user.entity_id} revision={entityLogoRevision(user.entity_id)} />
        </EntityEditor>
        <Link className="secondary" href="/painel/prestacoes">Prestações de contas</Link>
        <Link className="secondary" href={"/?entidade=" + user.entity_id}>Ver página pública</Link>
        <form action={logout}><button className="secondary">Sair</button></form>
      </nav>
    </section>
    {message && <p role="status" className="notice">{message}</p>}
    {query.erro && <p role="alert" className="notice">{query.erro === "documento" ? "Selecione um PDF válido de até 5 MB." : query.erro === "recibo" ? "Selecione um recibo em PDF de até 5 MB e confira se a prestação ainda está aberta." : query.erro === "anexos" ? "Confira os arquivos. Selecione anexos de até 5 MB cada e 20 MB por envio." : query.erro === "encerrado" ? "A prestação mensal ou o exercício já foi encerrado." : "A ação não foi aplicada. Confira a revisão do PDF, a justificativa ou o estado atual."}</p>}
    <div className="dashboard expense-dashboard">
      <section className="panel"><h2>Novo lançamento</h2><ExpenseForm creditors={creditors.map(row => row.name)} year={new Date().getFullYear()} managedYears={years} /></section>
      <RecentExpenses expenses={expenses} page={page} pages={pages} total={total} filters={filters} years={availableYears} attachments={expenseAttachments(user.entity_id, expenses.map(expense => expense.id))} expanded={Number(field(query.lancamento))} />
    </div>
  </>;
}
