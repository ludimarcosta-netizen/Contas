import Link from "next/link";
import { accountingReports, accountingYears, reportExpenses } from "../../../lib/accounting";
import { expenseQuery, panelUrl } from "../../../lib/expense-filters";
import { requireAccount } from "../../../lib/auth";
import { tramitaPortalUrl } from "../../../lib/tramita";
import { accountingPeriod, documentLabels, money, months } from "../../format";
import { PdfLink } from "../../pdf-viewer";
import { LetterEditor } from "./letter-editor";
import { RefreshStatus } from "./refresh-status";
import { PrepareSignatureButton, SignatureForm } from "./signature-form";
import { finishReport, manageYear, replaceReportDocument, retryReport, startReport, uploadBankStatement, uploadReceipt, uploadSupporting } from "./actions";

const notices: Record<string, string> = {
  invalido: "Confira os dados preenchidos.",
  exercicioAberto: "Exercício aberto.", exercicioEncerrado: "Exercício encerrado.",
  exercicioPendente: "Confira se o exercício já existe ou se todas as prestações foram entregues.",
  aberta: "Prestação aberta.", estado: "Confira se o exercício tem uma prestação aberta ou se a competência já foi entregue.",
  pdf: "Envie um comprovante em PDF de até 5 MB.", comprovante: "Comprovante salvo na área restrita.",
  documentoInvalido: "Selecione um documento em PDF de até 5 MB.",
  documentoSubstituido: "Documento substituído.",
  complemento: "Documentação complementar salva na área restrita.",
  vinculo: "A administração precisa vincular a conta da entidade no Tramita.",
  documentos: "Há rascunhos para publicar e despesas sem comprovante bancário. Confira as pendências na prestação.",
  rascunhosPendentes: "Os comprovantes já estão anexados. Publique os lançamentos em rascunho para poder encerrar.",
  recibosPendentes: "Os lançamentos estão publicados. Anexe os comprovantes bancários que faltam.",
  semLancamentos: "Cadastre pelo menos uma despesa para encerrar a prestação.",
  tamanho: "O conjunto de documentos excede 30 MB. Reduza o tamanho dos arquivos antes do envio.",
  extratoPendente: "Anexe o extrato bancário completo do período para preparar a assinatura.",
  extratoInvalido: "Selecione um extrato em PDF legível, sem senha, de até 20 MB.",
  extratoSalvo: "Extrato bancário salvo na área restrita.",
  integracao: "A integração do Contas com o Tramita precisa estar configurada e disponível.",
  signatario: "A administração precisa vincular o CPF do responsável a uma conta pessoal com identidade conferida no Tramita.",
  fila: "A conferência do andamento foi solicitada.",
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
  const pendingReports = reports.filter(report => report.needs_signature && !report.protocol && report.attempts < 8);

  return <div className="accounting-workspace">
    {pendingReports.length > 0 && <RefreshStatus preparing={pendingReports.some(report => !report.error && !report.signature_id)} />}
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
        const verificationUrl = report.signature_verification && tramitaPortalUrl(`/verificacao/${report.signature_verification}`);
        return <details key={report.id} id={`prestacao-${report.id}`} className="accounting-report" open={!report.protocol && !report.delivered_externally}>
          <summary>{accountingPeriod(report.year, report.month, report.end_month)} · {
            report.delivered_externally ? (expenses.length ? "Fechada e entregue à Prefeitura" : "Sem lançamentos importados")
              : report.protocol ? `Protocolo ${report.protocol}` : report.needs_signature && !report.signature_verification
                ? (report.signature_id ? "Aguardando assinatura" : "Preparando assinatura")
                : report.closed_at ? "Aguardando protocolo" : "Aberta"
          }</summary>
          <p>{report.object} · {money(expenses.reduce((sum, item) => sum + item.cents, 0))}</p>
          {!expenses.length && !report.closed_at && <p>Cadastre as despesas do período em Lançamentos.</p>}
          {!report.closed_at && expenses.length > 0 && <p className="notice">
            {drafts === 0 ? "Publicação em dia" : drafts === 1 ? "1 rascunho para publicar" : `${drafts} rascunhos para publicar`}
            {" · "}
            {missingReceipts === 0 ? "Todos os comprovantes anexados" : missingReceipts === 1 ? "1 comprovante pendente" : `${missingReceipts} comprovantes pendentes`}
          </p>}
          <ul className="accounting-expenses">{expenses.map(expense => {
            const documentLabel = documentLabels[expense.document_type].toLowerCase();
            const reviewQuery = expenseQuery({ search: expense.invoice, year: report.year, month: expense.month, status: "draft" });
            reviewQuery.set("lancamento", String(expense.id));
            return <li key={expense.id}>
            <div><strong>{expense.creditor}</strong><br />Documento {expense.invoice} · {months[expense.month - 1]} · {money(expense.cents)}{expense.status === "draft" && " · Rascunho"}</div>
            {!report.closed_at && expense.status === "draft" && <p>
              <Link href={panelUrl(reviewQuery) + `#lancamento-${expense.id}`}>Revisar e publicar lançamento</Link>
            </p>}
            <div className="accounting-document-links">
              <PdfLink id={expense.id} title={`Visualizar ${documentLabel} (PDF)`} />
              {Boolean(expense.has_receipt) && <PdfLink href={`/painel/prestacoes/arquivos/${expense.id}?tipo=comprovante`} title="Visualizar comprovante bancário (PDF)" />}
            </div>
            {!report.closed_at && <details>
              <summary>Substituir {documentLabel} do lançamento</summary>
              <form className="accounting-fields" action={replaceReportDocument.bind(null, report.id, expense.id)}>
                <label>Novo documento (PDF, até 5 MB) <input type="file" name="pdf" accept="application/pdf,.pdf" required /></label>
                <button className="secondary">Salvar novo documento</button>
              </form>
              {expense.status === "published" && <p>O novo PDF também será exibido no portal público.</p>}
            </details>}
            {!report.closed_at && <form className="accounting-fields" action={uploadReceipt.bind(null, report.id, expense.id)}>
              <label>Comprovante bancário (PDF) <input type="file" name="receipt" accept="application/pdf,.pdf" required /></label>
              <button className="secondary">{expense.has_receipt ? "Substituir" : "Enviar comprovante"}</button>
            </form>}
            </li>;
          })}</ul>
          {Boolean(report.has_statement) && <p><PdfLink href={`/painel/prestacoes/arquivos/${report.id}?tipo=extrato`} title="Visualizar extrato bancário (PDF)" /></p>}
          {!report.closed_at && <form className="accounting-fields" action={uploadBankStatement.bind(null, report.id)}>
            <label>Extrato bancário completo do período (PDF, obrigatório, até 20 MB)
              <input type="file" name="statement" accept="application/pdf,.pdf" required />
            </label>
            <button className="secondary">{report.has_statement ? "Substituir extrato" : "Enviar extrato"}</button>
          </form>}
          {Boolean(report.has_support) && <p><a href={`/painel/prestacoes/arquivos/${report.id}?tipo=complemento`}>Baixar documentação complementar</a></p>}
          {!report.closed_at && <form className="accounting-fields" action={uploadSupporting.bind(null, report.id)}>
            <label>Documentação complementar do convênio (PDF)
              <small>Inclua a conciliação bancária, a nota de empenho ou outros documentos exigidos para o convênio, quando aplicável.</small>
              <input type="file" name="supporting" accept="application/pdf,.pdf" required />
            </label>
            <button className="secondary">{report.has_support ? "Substituir complemento" : "Enviar complemento"}</button>
          </form>}
          {!report.closed_at && !report.has_statement && <div className="signature-panel">
            <p>Anexe o extrato bancário completo do período para revisar o ofício.</p>
            <button type="button" className="secondary" disabled>Revisar ofício</button>
          </div>}
          {!report.closed_at && !!report.has_statement && <form action={finishReport.bind(null, report.id)}>
            <LetterEditor id={report.id}>
              <p>Ao encerrar, os lançamentos ficam bloqueados. Você poderá conferir os arquivos e assinar o ofício aqui no Contas.</p>
              <label className="entity-confirm"><input type="checkbox" name="confirm" required /> Conferi o ofício, os documentos e a cobertura do período no extrato. Autorizo o envio após a assinatura.</label>
              <div><PrepareSignatureButton /></div>
            </LetterEditor>
          </form>}
          <div className="accounting-document-links">
            {verificationUrl && <a href={verificationUrl} target="_blank" rel="noreferrer">Verificar assinatura no Tramita</a>}
            {Boolean(report.has_letter) && <>
              <PdfLink href={`/painel/prestacoes/arquivos/${report.id}?tipo=conferencia`} title="Conferir prestação completa (PDF)" />
              {Boolean(report.has_submission) && <a href={`/painel/prestacoes/arquivos/${report.id}?tipo=envio`}>Baixar prestação em PDF único</a>}
              {!report.has_statement && <a href={`/painel/prestacoes/arquivos/${report.id}?tipo=pacote`}>Baixar pacote histórico (ZIP)</a>}
              <a href={`/painel/prestacoes/arquivos/${report.id}?tipo=oficio`}>
                {verificationUrl ? "Baixar ofício assinado" : "Baixar ofício"}
              </a>
              {Boolean(report.has_relation) && <a href={`/painel/prestacoes/arquivos/${report.id}?tipo=relacao`}>Baixar relação de despesas</a>}
            </>}
          </div>
          {report.needs_signature && !report.signature_verification && report.closed_by === user.id &&
            <div id={`assinatura-${report.id}`} className="signature-anchor">
              {report.signature_id ? <SignatureForm id={report.id} /> : !report.error &&
                <p role="status" className="signature-panel signature-preparing">
                  <span className="signature-spinner" aria-hidden="true" />
                  <span><strong>Preparando ofício para assinatura…</strong><small>O campo de senha aparecerá aqui quando o documento estiver pronto.</small></span>
                </p>}
            </div>}
          {report.error && !report.delivered_externally && !report.protocol && <form action={retryReport.bind(null, report.id)}>
            <p role="status">Envio pendente ({report.error}). O sistema tenta novamente automaticamente até oito vezes.</p>
            <button className="secondary">Verificar fila e reativar tentativas esgotadas</button>
          </form>}
        </details>;
      })}
    </section>
  </div>;
}
