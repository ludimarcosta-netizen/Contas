export const expenseStatuses = { draft: "Rascunho", published: "Publicada", withdrawn: "Removida" } as const;
export type ExpenseStatus = keyof typeof expenseStatuses;

export type ExpenseFilters = {
  search: string;
  year: number | null;
  month: number | null;
  status: ExpenseStatus | null;
};

export function expenseQuery(filters: ExpenseFilters, page = 1) {
  const query = new URLSearchParams();
  if (filters.search) query.set("busca", filters.search);
  if (filters.year !== null) query.set("exercicio", String(filters.year));
  if (filters.month !== null) query.set("mes", String(filters.month));
  if (filters.status) query.set("situacao", filters.status);
  if (page > 1) query.set("pagina", String(page));
  return query;
}

export function panelUrl(query: URLSearchParams) {
  const search = query.toString();
  return search ? "/painel?" + search : "/painel";
}
