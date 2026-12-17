import Image from "next/image";
import Link from "next/link";
import { PdfLink } from "./pdf-viewer";
import { connection } from "next/server";
import { entities, normalize, publicExpenses, publicFundingTerms, publishedYears } from "../lib/expenses";
import { municipalAuthorizations, municipalTransfers } from "../lib/transfers";
import { documentLabels, field, formatDate, money, months } from "./format";

function measureRead<T>(read: () => T): [T, number] {
  const started = performance.now();
  const result = read();
  return [result, performance.now() - started];
}

function logSlowPortalRead(view: "directory" | "entity", duration: number) {
  if (duration < 100) return;
  console.warn(JSON.stringify({ event: "portal_read_slow", view, sqliteMs: Math.round(duration) }));
}

export default async function Portal({ searchParams }: PageProps<"/">) {
  await connection();
  const query = await searchParams;
  const [organizations, directoryDuration] = measureRead(entities);
  const selected = organizations.find(row => String(row.id) === field(query.entidade));
  if (!selected) {
    logSlowPortalRead("directory", directoryDuration);
    const search = field(query.busca);
    const rows = organizations.filter(row => normalize(row.name).includes(normalize(search)));
    return <>
      <section className="intro public-intro directory-intro">
        <div><h1>Despesas das entidades</h1><p>Consulte credores e notas fiscais das despesas custeadas com recursos públicos.</p></div>
        <form className="filter directory-search">
          <label>Buscar entidade<input type="search" name="busca" defaultValue={search} maxLength={160} placeholder="Nome da entidade" /></label>
          <button>Buscar</button>
        </form>
      </section>
      <section className="directory">
        <h2>Entidades participantes</h2>
        {rows.length ? <ul className="entity-list">{rows.map(row =>
          <li key={row.id}><Link href={"/?entidade=" + row.id}>
            <span className="entity-brand">{row.logo_revision && <Image src={`/logos/${row.id}?v=${row.logo_revision}`} alt="" width={48} height={48} className="entity-logo" />}{row.name}</span>
            <span className="directory-arrow" aria-hidden="true">↗</span></Link></li>
        )}</ul> : <p className="empty">{search ? "Nenhuma entidade encontrada." : "Ainda não há entidades cadastradas."}</p>}
      </section>
    </>;
  }

  const [{ transfers, authorizations, fundingTerms, expenseYears }, metadataDuration] = measureRead(() => ({
    transfers: municipalTransfers(selected.id),
    authorizations: municipalAuthorizations(selected.id),
    fundingTerms: publicFundingTerms(selected.id),
    expenseYears: publishedYears(selected.id),
  }));
  const years = Array.from(new Set([...expenseYears, ...transfers, ...authorizations, ...fundingTerms].map(row => row.year))).sort((a, b) => b - a);
  const year = (query.exercicio === undefined ? years[0] : years.find(item => String(item) === field(query.exercicio))) ?? null;
  const monthIndex = months.findIndex((_, i) => String(i + 1) === field(query.mes));
  const month = monthIndex < 0 ? null : monthIndex + 1;
  const transfer = transfers.find(row => row.year === year);
  const documents = authorizations.filter(row => row.year === year);
  const creditor = field(query.credor);
  const terms = fundingTerms.filter(row => year === null || row.year === year);
  const selectedTerm = field(query.termo);
  const term = terms.some(row => row.number === selectedTerm) ? selectedTerm : "";
  const [result, expensesDuration] = measureRead(() =>
    publicExpenses(selected.id, year, month, creditor, term, Number(field(query.pagina))));
  logSlowPortalRead("entity", directoryDuration + metadataDuration + expensesDuration);
  const groups = new Map<string, typeof result.rows>();
  function pageLink(page: number) {
    const filters = new URLSearchParams({
      entidade: String(selected!.id), exercicio: String(year ?? ""), mes: String(month ?? ""), credor: creditor,
      termo: term, pagina: String(page),
    });
    return "/?" + filters;
  }
  for (const row of result.rows) {
    const group = groups.get(row.creditor) ?? [];
    group.push(row);
    groups.set(row.creditor, group);
  }

  return <>
    <section className="intro public-intro">
      <Link href="/" className="back-link secondary">← Todas as entidades</Link>
      <div className="entity-brand entity-heading">
        {selected.logo_revision && <Image src={`/logos/${selected.id}?v=${selected.logo_revision}`} alt="" width={72} height={72} loading="eager" className="entity-logo" />}
        <div><h1>{selected.name}</h1><p>Despesas publicadas pela entidade.</p></div>
      </div>
    </section>
    <div className="public-controls">
    <section className="panel filter-panel">
      <h2>Filtros da consulta</h2>
      <form className="filter" key={JSON.stringify([selected.id, year, month, creditor, term])}>
        <input type="hidden" name="entidade" value={selected.id} />
        <label>Exercício<select name="exercicio" defaultValue={year ?? ""}><option value="">Todos</option>
          {years.map(year => <option key={year}>{year}</option>)}</select></label>
        <label>Mês<select name="mes" defaultValue={month ?? ""}><option value="">Todos</option>
          {months.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}</select></label>
        <label>Credor<input type="search" name="credor" defaultValue={creditor} maxLength={160} placeholder="Nome do credor" /></label>
        {!!terms.length && <label>Termo de fomento<select name="termo" defaultValue={term}>
          <option value="">Todos</option>
          {Array.from(new Map(terms.map(row => [row.number, row])).values(), row =>
            <option key={row.number} value={row.number}>{row.number} · {row.title}</option>)}
        </select></label>}
        <div className="filter-actions">
          <button>Aplicar filtros</button>
          <Link href={"/?entidade=" + selected.id + "&exercicio=&mes="}>Limpar</Link>
        </div>
      </form>
    </section>
    <section className="panel municipal-transfer">
      <div><h2>Valor Repassado pelo Município</h2>{year && <p>Exercício {year}</p>}</div>
      {transfer ? <strong>{money(transfer.cents)}</strong>
        : <p>{year ? "Valor não informado" : "Selecione um exercício"}</p>}
      <div className="municipal-authorization">
        <h3>Base legal e origem do recurso</h3>
        {documents.length
          ? <div className="stack">{documents.map(({ position, url, title }) => (
            <a key={position} href={url} target="_blank" rel="noopener noreferrer">
              {title ?? (documents.length === 1 ? "Consultar documento" : `Consultar documento ${position}`)}
            </a>
          ))}</div>
          : <p>{year ? "Link não informado" : "Selecione um exercício"}</p>}
      </div>
    </section>
    </div>
    <section className="panel creditor-panel">
      <div className="results creditor-header"><div><h2>Credores</h2><p>{result.creditors} credor(es) · {result.count} lançamento(s)</p></div>
        <div className="creditor-total"><small>Total no período selecionado</small><strong>{money(result.cents)}</strong></div>
      </div>
      {!groups.size && <p className="empty">Nenhuma despesa publicada para estes filtros.</p>}
      {Array.from(groups, ([name, entries]) => <details className="creditor-row" key={name}>
        <summary><span>{name}</span><strong>{money(entries.reduce((sum, row) => sum + row.cents, 0))}</strong></summary>
        <ul className="entries">{entries.map(row => <li key={row.id}>
          <div><strong>{row.description}</strong><small>{months[row.month - 1]}/{row.year} · Emissão em {formatDate(row.issued)}{row.funding_term && ` · Termo ${row.funding_term}`}</small></div>
          <div><strong>{money(row.cents)}</strong><PdfLink id={row.id} title={documentLabels[row.document_type] + " " + row.invoice + " (PDF)"} /></div>
        </li>)}</ul>
      </details>)}
      {result.last > 1 && <nav className="pagination" aria-label="Paginação dos credores">
        {result.page > 1 && <Link className="secondary" href={pageLink(result.page - 1)}>Anterior</Link>}
        <span>Página {result.page} de {result.last}</span>
        {result.page < result.last && <Link className="secondary" href={pageLink(result.page + 1)}>Próxima</Link>}
      </nav>}
    </section>
  </>;
}
