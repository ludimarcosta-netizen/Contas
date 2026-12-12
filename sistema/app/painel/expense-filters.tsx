"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { FormEvent } from "react";
import { expenseStatuses, panelUrl, type ExpenseFilters } from "../../lib/expense-filters";
import { months } from "../format";

export function ExpenseFilterForm({ filters, years }: { filters: ExpenseFilters; years: number[] }) {
  const router = useRouter();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    new FormData(event.currentTarget).forEach((value, name) => {
      if (typeof value === "string" && value.trim()) params.set(name, value.trim());
    });
    router.push(panelUrl(params), { scroll: false });
  }

  return <form action="/painel" method="get" onSubmit={submit} className="recent-filters" aria-label="Filtros dos lançamentos">
    <label className="recent-filter-search">Buscar lançamentos
      <input name="busca" type="search" defaultValue={filters.search} maxLength={160} placeholder="Credor, documento ou descrição" />
    </label>
    <label>Exercício<select name="exercicio" defaultValue={filters.year ?? ""}>
      <option value="">Todos</option>
      {years.map(year => <option key={year}>{year}</option>)}
    </select></label>
    <label>Mês<select name="mes" defaultValue={filters.month ?? ""}>
      <option value="">Todos</option>
      {months.map((month, index) => <option key={month} value={index + 1}>{month}</option>)}
    </select></label>
    <label>Situação<select name="situacao" defaultValue={filters.status ?? ""}>
      <option value="">Todas</option>
      {Object.entries(expenseStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label>
    <div className="recent-filter-actions">
      <button>Filtrar</button>
      <Link href="/painel" scroll={false}>Limpar filtros</Link>
    </div>
  </form>;
}
