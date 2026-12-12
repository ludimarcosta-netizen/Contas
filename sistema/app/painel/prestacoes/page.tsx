import Link from "next/link";
import { accountingReports, accountingYears, reportExpenses } from "../../../lib/accounting";
import { requireAccount } from "../../../lib/auth";
import { money, months } from "../../format";
import { finishReport, manageYear, retryReport, startReport, uploadReceipt, uploadSupporting } from "./actions";

const notices: Record<string, string> = {
  invalido: "Confira os dados preenchidos.",
  exercicioAberto: "Exercício aberto.", exercicioEncerrado: "Exercício encerrado.",
  exercicioPendente: "Confira se o exercício já existe ou se todos os meses com despesas foram protocolados.",
  aberta: "Prestação aberta.", estado: "Confira se o exercício está aberto e se essa competência já foi criada.",
  pdf: "Envie um comprovante em PDF de até 5 MB.", comprovante: "Comprovante salvo na área restrita.",
  complemento: "Documentação complementar salva na área restrita.",
  vinculo: "A administração precisa vincular a conta da entidade no Tramita.",
  documentos: "Publique os lançamentos da competência e anexe o comprovante bancário de cada despesa.",
  tamanho: "O conjunto de documentos excede 18 MB. Reduza o tamanho dos PDFs antes do envio.",
  integracao: "A integração com o servidor de IA e o Tramita precisa ser configurada.",
  encerrada: "Prestação encerrada e encaminhada para geração do ofício e protocolo.", fila: "Fila de envio consultada.",
};

export default async function AccountingPage({ searchParams }: PageProps<"/painel/prestacoes">) {
  const user = await requireAccount();
  const years = accountingYears(user.entity_id);
  const reports = accountingReports(user.entity_id);
  const query = (await searchParams).retorno;
  const message = typeof query === "string" && Object.hasOwn(notices, query) ? notices[query] : null;

  return <div className="accounting-workspace">
    <section className="workspace-intro results">
      <div><h1>Prestações de contas</h1><p>{user.name}</p></div>
      <Link href="/painel">Voltar aos lançamentos</Link>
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
    {years.some(year => !year.closed_at) && <section className="panel">
      <h2>Iniciar prestação mensal</h2>
      <form className="accounting-fields" action={startReport}>
        <label>Exercício <select name="year">{years.filter(year => !year.closed_at).map(year => <option key={year.year}>{year.year}</option>)}</select></label>
        <label>Competência <select name="month">{months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}</select></label>
        <label>Objeto do convênio <input required minLength={3} maxLength={400} name="object" /></label>
        <label>Número do termo de convênio <input maxLength={100} name="agreement" /></label>
        <button>Iniciar prestação</button>
      </form>
    </section>}
    <section className="panel">
      <h2>Prestações mensais</h2>
      {!reports.length && <p className="empty">Nenhuma prestação iniciada.</p>}
      {reports.map(report => {
        const expenses = reportExpenses(user.entity_id, report.year, report.month);
        return <details key={report.id} id={`prestacao-${report.id}`} className="accounting-report" open>
          <summary>{months[report.month - 1]} de {report.year} · {report.protocol ? `Protocolo ${report.protocol}` : report.closed_at ? "Aguardando protocolo" : "Aberta"}</summary>
          <p>{report.object} · {money(expenses.reduce((sum, item) => sum + item.cents, 0))}</p>
          {!expenses.length && <p>Cadastre as despesas dessa competência em Lançamentos.</p>}
          <ul className="accounting-expenses">{expenses.map(expense => <li key={expense.id}>
            <div><strong>{expense.creditor}</strong><br />Documento {expense.invoice} · {money(expense.cents)}{expense.status === "draft" && " · Rascunho"}</div>
            {expense.has_receipt && <a href={`/painel/prestacoes/arquivos/${expense.id}?tipo=comprovante`}>Baixar comprovante</a>}
            {!report.closed_at && <form className="accounting-fields" action={uploadReceipt.bind(null, report.id, expense.id)}>
              <label>Comprovante bancário (PDF) <input type="file" name="receipt" accept="application/pdf,.pdf" required /></label>
              <button className="secondary">{expense.has_receipt ? "Substituir" : "Enviar comprovante"}</button>
            </form>}
          </li>)}</ul>
          {Boolean(report.has_support) && <p><a href={`/painel/prestacoes/arquivos/${report.id}?tipo=complemento`}>Baixar documentação complementar</a></p>}
          {!report.closed_at && <form className="accounting-fields" action={uploadSupporting.bind(null, report.id)}>
            <label>Documentação complementar do convênio (PDF) <input type="file" name="supporting" accept="application/pdf,.pdf" required /></label>
            <button className="secondary">{report.has_support ? "Substituir complemento" : "Enviar complemento"}</button>
          </form>}
          {!report.closed_at && <form action={finishReport.bind(null, report.id)}>
            <p>Ao encerrar, os lançamentos ficam bloqueados e a prestação segue para o Tramita.</p>
            <label><input type="checkbox" name="confirm" required /> Conferi os documentos exigidos pelo serviço de prestação de contas de convênio e autorizo o envio.</label>
            <div><button>Encerrar e protocolar</button></div>
          </form>}
          {Boolean(report.has_letter) && <a href={`/painel/prestacoes/arquivos/${report.id}?tipo=oficio`}>Baixar ofício</a>}
          {report.error && !report.protocol && <form action={retryReport.bind(null, report.id)}>
            <p role="status">Envio pendente ({report.error}). O sistema tenta novamente automaticamente até oito vezes.</p>
            <button className="secondary">Verificar fila e reativar tentativas esgotadas</button>
          </form>}
        </details>;
      })}
    </section>
  </div>;
}
