import type { Stationery } from "./stationery";

export type Company = {
  name: string; cnpj: string | null; endereco?: string | null; numero?: string | null;
  complemento?: string | null; bairro?: string | null; cidade?: string | null; uf?: string | null;
  cep?: string | null; email?: string | null; telefone?: string | null;
};

export function tramitaStationery(company: Company): Stationery {
  const cnpj = company.cnpj?.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  const city = [company.cidade, company.uf].filter(Boolean).join(" – ");
  const address = [company.endereco, company.numero, company.complemento, company.bairro, city,
    company.cep && "CEP " + company.cep].filter(Boolean).join(", ");
  return {
    header: [cnpj && "CNPJ " + cnpj, address].filter(Boolean).join("\n"),
    footer: [company.email, company.telefone].filter(Boolean).join(" · "),
  };
}

export function letterhead(company: Company | null, saved?: Stationery | null): Stationery {
  const defaults = company ? tramitaStationery(company) : { header: "", footer: "" };
  if (!saved) return defaults;
  return {
    header: [...new Set([defaults.header, saved.header].flatMap(value => value.split(/\r?\n/).map(line => line.trim())).filter(Boolean))].join("\n"),
    footer: saved.footer,
  };
}
