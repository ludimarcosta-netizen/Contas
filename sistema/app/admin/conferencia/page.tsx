import Link from "next/link";
import { requireAdmin } from "../../../lib/auth";
import {
  buildConferenceIndex,
  CONFERENCE_ALERTS,
  type ConferenceAlertCode,
  type ConferenceFilterOptions,
} from "../../../lib/conference";
import { documentLabels, field, formatDate, money, months } from "../../format";
import { PdfLink } from "../../pdf-viewer";
import { PrintButton } from "./print-button";

function parseConferenceFilters(query: Record<string, string | string[] | undefined>): ConferenceFilterOptions {
  const entityRaw = Number(field(query.entidade));
  const yearRaw = Number(field(query.exercicio));
  const term = field(query.termo);
  const search = field(query.busca);
  const onlyAlerts = field(query.avisos) === "1";
  const typeRaw = field(query.tipo);
  const alertCode = Object.hasOwn(CONFERENCE_ALERTS, typeRaw) ? (typeRaw as ConferenceAlertCode) : "";
  const includeWithdrawn = field(query.retiradas) !== "0";

  return {
    entityId: Number.isSafeInteger(entityRaw) && entityRaw > 0 ? entityRaw : null,
    year: Number.isSafeInteger(yearRaw) && yearRaw >= 1900 && yearRaw <= 2100 ? yearRaw : null,
    term,
    search,
    onlyAlerts,
    alertCode,
    includeWithdrawn,
  };
}

function buildQueryUrl(base: string, filters: ConferenceFilterOptions, extra?: Record<string, string>) {
  const params = new URLSearchParams();
  if (filters.entityId) params.set("entidade", String(filters.entityId));
  if (filters.year) params.set("exercicio", String(filters.year));
  if (filters.term) params.set("termo", filters.term);
  if (filters.search) params.set("busca", filters.search);
  if (filters.onlyAlerts) params.set("avisos", "1");
  if (filters.alertCode) params.set("tipo", filters.alertCode);
  if (filters.includeWithdrawn === false) params.set("retiradas", "0");
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

const statusLabels = { published: "Publicado", draft: "Rascunho", withdrawn: "Retirado" } as const;
const severityLabels = { critical: "Crítico", warning: "Atenção", info: "Informativo" } as const;

export default async function ConferencePage({ searchParams }: PageProps<"/admin/conferencia">) {
  await requireAdmin();
  const query = await searchParams;
  const filters = parseConferenceFilters(query);
  const report = await buildConferenceIndex(filters);
  const expandAll = Boolean(filters.onlyAlerts || filters.alertCode || filters.search);

  const exportPdfUrl = buildQueryUrl("/admin/conferencia/exportar", filters, { formato: "pdf" });
  const exportCsvUrl = buildQueryUrl("/admin/conferencia/exportar", filters, { formato: "csv" });

  return (
    <div className="conference-workspace">
      <section className="workspace-intro results conference-no-print">
        <div>
          <h1>Índice de conferência</h1>
          <p>Conferência de notas por credor e parcela para o Controle Interno.</p>
        </div>
        <nav className="workspace-actions" aria-label="Ações do índice de conferência">
          <a className="secondary" href={exportPdfUrl}>Baixar PDF</a>
          <a className="secondary" href={exportCsvUrl}>Exportar CSV</a>
          <PrintButton />
          <Link className="secondary" href="/admin">Voltar à administração</Link>
        </nav>
      </section>

      <section className="panel conference-no-print">
        <h2>Filtros</h2>
        <form className="filter conference-filter-form" method="get" action="/admin/conferencia">
          <label>
            Entidade
            <select name="entidade" defaultValue={filters.entityId ?? ""}>
              <option value="">Todas as entidades</option>
              {report.entities.map(ent => (
                <option key={ent.id} value={ent.id}>{ent.name}</option>
              ))}
            </select>
          </label>
          <label>
            Exercício
            <select name="exercicio" defaultValue={filters.year ?? ""}>
              <option value="">Todos</option>
              {report.availableYears.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </label>
          {report.availableTerms.length > 0 && (
            <label>
              Termo de fomento
              <select name="termo" defaultValue={filters.term ?? ""}>
                <option value="">Todos</option>
                {Array.from(
                  new Map(report.availableTerms.map(t => [t.number, t])).values(),
                  t => (
                    <option key={t.number} value={t.number}>{t.number} · {t.title}</option>
                  ),
                )}
              </select>
            </label>
          )}
          <label>
            Busca (credor, nota, parcela ou descrição)
            <input type="search" name="busca" defaultValue={filters.search} maxLength={160} placeholder="Ex.: NFS-e 20, nome do credor" />
          </label>
          <label className="check conference-checkbox">
            <input type="checkbox" name="avisos" value="1" defaultChecked={filters.onlyAlerts} />
            Somente lançamentos com avisos
          </label>
          {filters.alertCode && <input type="hidden" name="tipo" value={filters.alertCode} />}
          <div className="filter-actions">
            <button>Aplicar filtros</button>
            <Link className="secondary" href="/admin/conferencia">Limpar</Link>
          </div>
        </form>
      </section>

      <section className="panel conference-summary" aria-label="Resumo da conferência">
        <div className="conference-kpi">
          <small>Credores</small>
          <strong>{report.summary.creditorCount}</strong>
        </div>
        <div className="conference-kpi">
          <small>Lançamentos</small>
          <strong>{report.summary.entryCount}</strong>
          <small>{report.summary.activeCount} ativo(s) · {report.summary.withdrawnCount} retirado(s)</small>
        </div>
        <div className="conference-kpi">
          <small>Total ativo</small>
          <strong>{money(report.summary.activeCents)}</strong>
          {report.summary.transferCents !== null && <small>Repasse: {money(report.summary.transferCents)}</small>}
        </div>
        <div className="conference-kpi">
          <small>Alertas críticos</small>
          <strong className={report.summary.criticalCount > 0 ? "kpi-critical" : ""}>{report.summary.criticalCount}</strong>
        </div>
        <div className="conference-kpi">
          <small>Alertas de atenção</small>
          <strong className={report.summary.warningCount > 0 ? "kpi-warning" : ""}>{report.summary.warningCount}</strong>
        </div>
      </section>

      <section className="panel conference-no-print">
        <div className="results">
          <h2>Indicadores de conferência (13 verificações)</h2>
          {filters.alertCode && (
            <Link className="secondary" href={buildQueryUrl("/admin/conferencia", filters, { tipo: "" })}>
              Limpar filtro de aviso
            </Link>
          )}
        </div>
        <div className="conference-chips">
          {report.alertCounts.map(item => {
            const active = filters.alertCode === item.code;
            const href = buildQueryUrl("/admin/conferencia", filters, { tipo: active ? "" : item.code });
            return (
              <Link
                key={item.code}
                href={href}
                className={`alert-chip severity-${item.severity}${active ? " is-active" : ""}${item.count === 0 ? " is-zero" : ""}`}
              >
                <span>{item.shortLabel}</span>
                <strong>{item.count}</strong>
              </Link>
            );
          })}
        </div>
      </section>

      {report.globalAlerts.length > 0 && (
        <section className="panel">
          <h2>Alertas financeiros e cadastrais</h2>
          <ul className="conference-global-alerts">
            {report.globalAlerts.map((item, index) => (
              <li key={`${item.code}-${item.entityId}-${index}`} className={`conference-alert-box severity-${item.severity}`}>
                <strong>[{item.entityName}] {item.label}</strong>
                <span>{item.detail}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel">
        <div className="results">
          <div>
            <h2>Notas por credor</h2>
            <p>{report.summary.creditorCount} credor(es) · {report.summary.entriesWithAlerts} lançamento(s) com aviso(s)</p>
          </div>
          <strong className="conference-total">{money(report.summary.activeCents)}</strong>
        </div>

        {!report.creditors.length && <p className="empty">Nenhum lançamento encontrado para estes filtros.</p>}

        {report.creditors.map(group => (
          <details className="creditor-row conference-creditor" key={group.key} open={expandAll || group.criticalCount > 0}>
            <summary>
              <span className="conference-creditor-title">
                <span>{group.creditorName}</span>
                {!filters.entityId && <small>{group.entityName}</small>}
              </span>
              <span className="conference-creditor-badges">
                {group.criticalCount > 0 && <span className="alert-badge severity-critical">{group.criticalCount} crítico(s)</span>}
                {group.warningCount > 0 && <span className="alert-badge severity-warning">{group.warningCount} atenção</span>}
                {group.infoCount > 0 && <span className="alert-badge severity-info">{group.infoCount} info</span>}
              </span>
              <strong>{money(group.activeCents)} · {group.entryCount} item(ns)</strong>
            </summary>

            {group.similarCreditors.length > 0 && (
              <p className="conference-alert-box severity-warning">
                <strong>Nomes parecidos cadastrados na entidade:</strong> {group.similarCreditors.join(", ")}
              </p>
            )}

            <ul className="conference-entries">
              {group.entries.map(entry => (
                <li key={entry.id} className={`conference-entry${entry.alerts.some(a => a.severity === "critical") ? " has-critical" : ""}`}>
                  <div className="conference-entry-head">
                    <div>
                      <strong>
                        {documentLabels[entry.documentType]} {entry.invoice}
                      </strong>
                      <small>
                        Parcela: {entry.parcelLabel} ({months[entry.month - 1]}/{entry.year}) · Emissão {formatDate(entry.issued)}
                        {entry.fundingTerm ? ` · Termo ${entry.fundingTerm}` : ""} · ID {entry.id} · {statusLabels[entry.status]}
                        {entry.reportProtocol ? ` · Protocolo ${entry.reportProtocol}` : entry.reportDeliveredExternally ? " · Entregue à Prefeitura" : ""}
                      </small>
                      <p className="conference-desc">{entry.description}</p>
                      {(entry.sourceFile || entry.pageCount > 0) && (
                        <small>
                          PDF: {entry.pageCount} pág.{entry.declaredPages ? ` (texto indica ${entry.declaredPages})` : ""}
                          {entry.sourceFile ? ` · Origem: ${entry.sourceFile}${entry.sourcePages ? ` (p. ${entry.sourcePages})` : ""}` : ""}
                        </small>
                      )}
                    </div>
                    <div className="conference-entry-side">
                      <strong className="conference-entry-value">{money(entry.cents)}</strong>
                      <div className="conference-entry-links conference-no-print">
                        <PdfLink
                          href={`/admin/conferencia/arquivo/${entry.id}?tipo=nota&visualizar=1`}
                          title={`${documentLabels[entry.documentType]} ${entry.invoice} (PDF)`}
                        />
                        {entry.hasReceipt && (
                          <PdfLink
                            href={`/admin/conferencia/arquivo/${entry.id}?tipo=comprovante&visualizar=1`}
                            title="Comprovante bancário (PDF)"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                  {entry.alerts.length > 0 && (
                    <ul className="conference-entry-alerts">
                      {entry.alerts.map((alert, idx) => (
                        <li key={`${alert.code}-${idx}`} className={`conference-alert-box severity-${alert.severity}`}>
                          <strong>[{severityLabels[alert.severity]}] {alert.label}</strong>
                          <span>{alert.detail}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </section>
    </div>
  );
}
