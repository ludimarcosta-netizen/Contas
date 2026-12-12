import Link from "next/link";
import { accountingReports, accountingYears, reportExpenses } from "../../../lib/accounting";
import { expenseQuery, panelUrl } from "../../../lib/expense-filters";
import { requireAccount } from "../../../lib/auth";
import { accountingPeriod, money, months } from "../../format";
import { LetterEditor } from "./letter-editor";
import { finishReport, manageYear, retryReport, startReport, uploadReceipt, uploadSupporting } from "./actions";

const notices: Record<string, string> = {
  invalido: "Confira os dados preenchidos.",
  exercicioAberto: "Exercício aberto.", exercicioEncerrado: "Exercício encerrado.",
  exercicioPendente: "Confira se o exercício já existe ou se todas as prestações foram entregues.",
  aberta: "Prestação aberta.", estado: "Confira se o exercício tem uma prestação aberta ou se a competência já foi entregue.",
  pdf: "Envie um comprovante em PDF de até 5 MB.", comprovante: "Comprovante salvo na área restrita.",
  complemento: "Documentação complementar salva na área restrita.",
  vinculo: "A administração precisa vincular a conta da entidade no Tramita.",
  documentos: "Há rascunhos para publicar e despesas sem comprovante bancário. Confira as pendências na prestação.",
  rascunhosPendentes: "Os comprovantes já estão anexados. Publique os lançamentos em rascunho para poder encerrar.",
  recibosPendentes: "Os lançamentos estão publicados. Anexe os comprovantes bancários que faltam.",
  semLancamentos: "Cadastre pelo menos uma despesa para encerrar a prestação.",
  tamanho: "O conjunto de documentos excede 18 MB. Reduza o tamanho dos arquivos antes do envio.",
  integracao: "A integração com o servidor de IA e o Tramita precisa ser configurada.",
  encerrada: "Prestação encerrada e encaminhada para geração do ofício e protocolo.", fila: "Fila de envio consultada.",
};

export default async function AccountingPage({ searchParams }: PageProps<"/painel/prestacoes">) {
  const user = await requireAccount();
  const years = accountingYears(user.entity_id);
  const reports = accountingReports(user.entity_id);
  const latest = reports[0];
  const options = years.filter(year => !year.closed_at && !reports.some(report => report.year === year.year && !report.closed_at))
    .flatMap(year => {
      const last = Math.max(0, ...reports.filter(report => report.year === year.year).map(report => report.end_month));
      return months.flatMap((month, index) => index + 1 > last ? [{ year: year.year, month: index + 1, name: month }] : []);
    });
  const query = (await searchParams).retorno;
  const message = typeof query === "string" && Object.hasOwn(notices, query) ? notices[query] : null;

  return <div className="accounting-workspace">
    <section className="workspace-intro results">
      <div><h1>Prestações de contas</h1><p>{user.name}</p></div>
      <nav className="workspace-actions" aria-label="Ações da prestação">
        <Link className="secondary" href="/painel">Voltar aos lançamentos</Link>
      </nav>
    </section>
    {message && <p role="status" className="notice">{message}</p>}
    <section className="panel">
      <h2>Exercícios</h2>
      <form className="accounting-fields" action={manageYear}>
        <label>Ano <input required type="number" min="1900" max="2100" name="year" defaultValue={new Date().getFullYear()} /></label>
        <button name="operation" value="open">Abrir exercício</button>
      </form>
      <ul className="entries">{years.map(year => <li key={year.year}>
        <span>{year.year} · {year.closed_at ? "Encerrado" : "Aberto"}</span>
        {!year.closed_at && <form action={manageYear}>
          <input type="hidden" name="year" value={year.year} />
          <button className="secondary" name="operation" value="close">Encerrar exercício</button>
        </form>}
      </li>)}</ul>
    </section>
    {options.length > 0 && <section className="panel">
      <h2>Iniciar prestação</h2>
      <form className="accounting-fields" action={startReport}>
        <label>Competência inicial <select name="period" required>
          {options.map(option => <option key={`${option.year}-${option.month}`} value={`${option.year}-${option.month}`}>
            {option.name} de {option.year}
          </option>)}
        </select></label>
        <label>Objeto do convênio <input required minLength={3} maxLength={400} name="object" defaultValue={latest?.object ?? ""} /></label>
        <label>Número do termo de convênio <input maxLength={100} name="agreement" defaultValue={latest?.agreement ?? ""} /></label>
        <button>Iniciar prestação</button>
      </form>
    </section>}
    <section className="panel">
      <h2>Prestações por período</h2>
      {!reports.length && <p className="empty">Nenhuma prestação iniciada.</p>}
      {reports.map(report => {
        const expenses = reportExpenses(user.entity_id, report.year, report.month, report.end_month);
        const drafts = expenses.filter(expense => expense.status === "draft").length;
        const missingReceipts = expenses.filter(expense => !expense.has_receipt).length;
        return <details key={report.id} id={`prestacao-${report.id}`} className="accounting-report" open={!report.closed_at}>
          <summary>{accountingPeriod(report.year, report.month, report.end_month)} · {
            report.delivered_externally ? (expenses.length ? "Fechada e entregue à Prefeitura" : "Sem lançamentos importados")
              : report.protocol ? `Protocolo ${report.protocol}` : report.closed_at ? "Aguardando protocolo" : "Aberta"
          }</summary>
          <p>{report.object} · {money(expenses.reduce((sum, item) => sum + item.cents, 0))}</p>
          {!expenses.length && !report.closed_at && <p>Cadastre as despesas do período em Lançamentos.</p>}
          {!report.closed_at && expenses.length > 0 && <p className="notice">
            {drafts === 0 ? "Publicação em dia" : drafts === 1 ? "1 rascunho para publicar" : `${drafts} rascunhos para publicar`}
            {" · "}
            {missingReceipts === 0 ? "Todos os comprovantes anexados" : missingReceipts === 1 ? "1 comprovante pendente" : `${missingReceipts} comprovantes pendentes`}
          </p>}
          <ul className="accounting-expenses">{expenses.map(expense => {
            const reviewQuery = expenseQuery({ search: expense.invoice, year: report.year, month: expense.month, status: "draft" });
            reviewQuery.set("lancamento", String(expense.id));
            return <li key={expense.id}>
            <div><strong>{expense.creditor}</strong><br />Documento {expense.invoice} · {months[expense.month - 1]} · {money(expense.cents)}{expense.status === "draft" && " · Rascunho"}</div>
            {!report.closed_at && expense.status === "draft" && <p>
              <Link href={panelUrl(reviewQuery) + `#lancamento-${expense.id}`}>Revisar e publicar lançamento</Link>
            </p>}
            {Boolean(expense.has_receipt) && <a href={`/painel/prestacoes/arquivos/${expense.id}?tipo=comprovante`}>Baixar comprovante</a>}
            {!report.closed_at && <form className="accounting-fields" action={uploadReceipt.bind(null, report.id, expense.id)}>
              <label>Comprovante bancário (PDF) <input type="file" name="receipt" accept="application/pdf,.pdf" required /></label>
              <button className="secondary">{expense.has_receipt ? "Substituir" : "Enviar comprovante"}</button>
            </form>}
            </li>;
          })}</ul>
          {Boolean(report.has_support) && <p><a href={`/painel/prestacoes/arquivos/${report.id}?tipo=complemento`}>Baixar documentação complementar</a></p>}
          {!report.closed_at && <form className="accounting-fields" action={uploadSupporting.bind(null, report.id)}>
            <label>Documentação complementar do convênio (PDF) <input type="file" name="supporting" accept="application/pdf,.pdf" required /></label>
            <button className="secondary">{report.has_support ? "Substituir complemento" : "Enviar complemento"}</button>
          </form>}
          {!report.closed_at && <form action={finishReport.bind(null, report.id)}>
            <LetterEditor id={report.id}>
              <p>Ao encerrar, os lançamentos ficam bloqueados e a prestação segue para o Tramita.</p>
              <label className="entity-confirm"><input type="checkbox" name="confirm" required /> Conferi o ofício e os documentos e autorizo o envio.</label>
              <div><button>Encerrar e protocolar</button></div>
            </LetterEditor>
          </form>}
          {Boolean(report.has_letter) && <a href={`/painel/prestacoes/arquivos/${report.id}?tipo=oficio`}>Baixar ofício e relação de despesas</a>}
          {report.error && !report.delivered_externally && !report.protocol && <form action={retryReport.bind(null, report.id)}>
            <p role="status">Envio pendente ({report.error}). O sistema tenta novamente automaticamente até oito vezes.</p>
            <button className="secondary">Verificar fila e reativar tentativas esgotadas</button>
          </form>}
        </details>;
      })}
    </section>
  </div>;
}
