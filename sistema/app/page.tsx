import Link from "next/link";
import { PdfLink } from "./pdf-viewer";
import { connection } from "next/server";
import { entities, normalize, publicExpenses, publishedYears, type Expense } from "../lib/expenses";
import { documentLabels, field, formatDate, money, months } from "./format";

export default async function Portal({ searchParams }: PageProps<"/">) {
  await connection();
  const query = await searchParams;
  const selected = entities().find(row => String(row.id) === field(query.entidade));
  if (!selected) {
    const search = field(query.busca);
    const rows = entities().filter(row => normalize(row.name).includes(normalize(search)));
    return <>
      <section className="intro"><h1>Despesas das entidades</h1><p>Consulte credores e notas fiscais das despesas custeadas com recursos públicos.</p></section>
      <section className="panel">
        <h2>Entidades participantes</h2>
        <form className="filter compact">
          <label>Buscar entidade<input type="search" name="busca" defaultValue={search} maxLength={160} placeholder="Nome da entidade" /></label>
          <button>Buscar</button>
        </form>
        {rows.length ? <ul className="entity-list">{rows.map(row =>
          <li key={row.id}><Link href={"/?entidade=" + row.id}><span>{row.name}</span><span aria-hidden="true">↗</span></Link></li>
        )}</ul> : <p className="empty">{search ? "Nenhuma entidade encontrada." : "Ainda não há entidades cadastradas."}</p>}
      </section>
    </>;
  }

  const years = publishedYears(selected.id);
  const defaultPeriod = query.exercicio === undefined && query.mes === undefined ? years[0] : undefined;
  const year = defaultPeriod?.year ?? years.find(item => String(item.year) === field(query.exercicio))?.year ?? null;
  const monthIndex = months.findIndex((_, i) => String(i + 1) === field(query.mes));
  const month = defaultPeriod?.latest_month ?? (monthIndex < 0 ? null : monthIndex + 1);
  const creditor = field(query.credor);
  const rows = publicExpenses(selected.id, year, month, creditor);
  const groups = new Map<string, Expense[]>();
  for (const row of rows) {
    const group = groups.get(row.creditor) ?? [];
    group.push(row);
    groups.set(row.creditor, group);
  }

  return <>
    <section className="intro">
      <Link href="/">← Todas as entidades</Link>
      <h1>{selected.name}</h1><p>Despesas publicadas pela entidade.</p>
    </section>
    <section className="panel">
      <h2>Filtros da consulta</h2>
      <form className="filter" key={JSON.stringify([selected.id, year, month, creditor])}>
        <input type="hidden" name="entidade" value={selected.id} />
        <label>Exercício<select name="exercicio" defaultValue={year ?? ""}><option value="">Todos</option>
          {years.map(({ year }) => <option key={year}>{year}</option>)}</select></label>
        <label>Mês<select name="mes" defaultValue={month ?? ""}><option value="">Todos</option>
          {months.map((name, i) => <option key={name} value={i + 1}>{name}</option>)}</select></label>
        <label>Credor<input type="search" name="credor" defaultValue={creditor} maxLength={160} placeholder="Nome do credor" /></label>
        <button>Aplicar filtros</button>
        <Link href={"/?entidade=" + selected.id + "&exercicio=&mes="}>Limpar</Link>
      </form>
    </section>
    <section className="panel">
      <div className="results"><div><h2>Credores</h2><p>{groups.size} credor(es) · {rows.length} lançamento(s)</p></div>
        <div><small>Total no período selecionado</small><strong>{money(rows.reduce((sum, row) => sum + row.cents, 0))}</strong></div>
      </div>
      {!groups.size && <p className="empty">Nenhuma despesa publicada para estes filtros.</p>}
      {Array.from(groups, ([name, entries]) => <details key={name}>
        <summary><span>{name}</span><strong>{money(entries.reduce((sum, row) => sum + row.cents, 0))}</strong></summary>
        <ul className="entries">{entries.map(row => <li key={row.id}>
          <div><strong>{row.description}</strong><small>{months[row.month - 1]}/{row.year} · Emissão em {formatDate(row.issued)}</small></div>
          <div><strong>{money(row.cents)}</strong><PdfLink id={row.id} title={documentLabels[row.document_type] + " " + row.invoice + " (PDF)"} /></div>
        </li>)}</ul>
      </details>)}
    </section>
  </>;
}
