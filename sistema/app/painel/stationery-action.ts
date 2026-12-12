"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAccount } from "../../lib/auth";
import { database } from "../../lib/database.mjs";
import { tramitaAccount } from "../../lib/accounting";
import { accountingCompany } from "../../lib/accounting-delivery";
import { tramitaStationery } from "../../lib/letterhead";

type Result = { message: string; error: boolean } | null;
const text = z.string().trim().max(640).refine(value => value.split(/\r?\n/).length <= 3);

export async function loadTramitaStationery() {
  const user = await requireAccount();
  const account = tramitaAccount(user.entity_id);
  if (!account) return null;
  const company = await accountingCompany(account);
  return { stationery: tramitaStationery(company), name: company.name };
}

export async function updateStationery(_: Result, form: FormData): Promise<Result> {
  const user = await requireAccount();
  const input = z.object({ header: text, footer: text }).safeParse(Object.fromEntries(form));
  if (!input.success) return { message: "Use até três linhas e 640 caracteres em cada campo.", error: true };
  database().prepare(`INSERT INTO entity_stationery(entity_id, header, footer) VALUES (?, ?, ?)
    ON CONFLICT(entity_id) DO UPDATE SET header = excluded.header, footer = excluded.footer`)
    .run(user.entity_id, input.data.header, input.data.footer);
  revalidatePath("/painel");
  revalidatePath("/painel/prestacoes");
  return { message: "Cabeçalho e rodapé salvos.", error: false };
}
