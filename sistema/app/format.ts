export const money = (cents: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(cents / 100);
export const months = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
export const formatDate = (date: string) => date.split("-").reverse().join("/");
export function field(value: string | string[] | undefined) {
  return typeof value === "string" ? value.trim().slice(0, 160) : "";
}

export const documentLabels = { invoice: "Nota fiscal", boleto: "Boleto", receipt: "Recibo", tariff: "Tarifa bancária" } as const;
