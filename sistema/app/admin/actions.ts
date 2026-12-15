"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { changeMember, registerEntity, registerMember, renameEntity, resetMemberPassword } from "../../lib/admin";
import { requireAdmin } from "../../lib/auth";
import { tramitaRequest } from "../../lib/tramita";
import { saveMunicipalAuthorization, saveMunicipalTransfer } from "../../lib/transfers";

const displayName = z.string().trim().min(2).max(160).transform(value => value.normalize("NFC").replace(/\s+/g, " "));

export async function createEntity(_previous: string, form: FormData) {
  await requireAdmin();
  const name = displayName.safeParse(form.get("name"));
  if (!name.success) return "Informe o nome da entidade.";
  if (!registerEntity(name.data)) return "Já existe uma entidade com esse nome.";
  revalidatePath("/admin");
  revalidatePath("/");
  return "Entidade cadastrada.";
}

type EntityUpdate = { message: string; error: boolean } | null;

export async function updateEntity(id: number, _previous: EntityUpdate, form: FormData): Promise<EntityUpdate> {
  await requireAdmin();
  const name = displayName.safeParse(form.get("name"));
  if (!name.success) return { message: "Informe o nome da entidade.", error: true };
  if (!Number.isSafeInteger(id) || id < 1 || !renameEntity(id, name.data)) {
    return { message: "A entidade não existe ou esse nome já está em uso.", error: true };
  }

  revalidatePath("/admin");
  revalidatePath("/");
  revalidatePath("/painel");
  return { message: "Entidade atualizada.", error: false };
}

type MemberResult = { error?: string; password?: string; message?: string };

async function resolveMemberSigner(form: FormData) {
  const cpf = String(form.get("signerCpf") ?? "").trim().replace(/[.-]/g, "");
  const unlink = form.get("unlinkSigner") === "on";
  if (!cpf) return unlink ? null : undefined;
  if (unlink) throw new Error("Escolha entre remover o vínculo ou informar outro CPF.");
  if (!/^\d{11}$/.test(cpf)) throw new Error("Informe um CPF com 11 dígitos.");
  let response: Response;
  try { response = await tramitaRequest("/assinatura/elegibilidade", randomUUID(), { cpf }); }
  catch { throw new Error("Não foi possível consultar o Tramita."); }
  if (response.status >= 500) throw new Error("Não foi possível consultar o Tramita.");
  if (response.status === 400) throw new Error("Informe um CPF válido.");
  if (!response.ok) throw new Error("CPF sem conta pessoal com identidade conferida no Tramita.");
  const result = z.object({ signer: z.uuid() }).safeParse(await response.json().catch(() => null));
  if (!result.success) throw new Error("Não foi possível confirmar a conta pessoal no Tramita.");
  return result.data.signer;
}

const municipalTransferInput = z.object({
  year: z.coerce.number().int().min(1900).max(2100),
  value: z.string().trim().regex(/^(?:\d{1,9}(?:[,.]\d{1,2})?|\d{1,3}(?:\.\d{3}){1,2}(?:,\d{1,2})?)$/)
    .transform(input => {
      const grouped = /^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(input);
      const [whole, fraction = ""] = (grouped ? input.replaceAll(".", "") : input).split(/[,.]/);
      return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
    }),
});

export async function updateMunicipalTransfer(id: number, _previous: EntityUpdate, form: FormData): Promise<EntityUpdate> {
  const admin = await requireAdmin();
  const input = municipalTransferInput.safeParse({ year: form.get("year"), value: form.get("value") });
  if (!input.success) return { message: "Informe o exercício e um valor válido em reais.", error: true };
  if (!Number.isSafeInteger(id) || id < 1 || !saveMunicipalTransfer(id, input.data.year, input.data.value, admin.id)) {
    return { message: "Entidade indisponível.", error: true };
  }
  revalidatePath("/admin");
  revalidatePath("/");
  return { message: "Valor repassado atualizado.", error: false };
}

export async function updateMunicipalAuthorization(id: number, _previous: EntityUpdate, form: FormData): Promise<EntityUpdate> {
  const admin = await requireAdmin();
  const year = z.coerce.number().int().min(1900).max(2100).safeParse(form.get("year"));
  const urls = form.getAll("url");
  const titles = form.getAll("title");
  const documentSchema = z.object({
    title: z.string().trim().max(120).transform(value => value || null),
    url: z.string().trim().max(2048).transform(value => URL.parse(value))
      .refine(url => url && ["http:", "https:"].includes(url.protocol) && !url.username && !url.password)
      .transform(url => url!.href),
  });
  const documents = z.array(documentSchema).min(1).safeParse(urls.map((url, index) => ({ url, title: titles[index] ?? "" })));
  if (!year.success || !documents.success || titles.length > urls.length) {
    return { message: "Informe o exercício e um endereço válido que comece com http:// ou https://.", error: true };
  }
  if (!Number.isSafeInteger(id) || id < 1 || !saveMunicipalAuthorization(id, year.data, documents.data, admin.id)) {
    return { message: "Entidade indisponível.", error: true };
  }
  revalidatePath("/admin");
  revalidatePath("/");
  return { message: documents.data.length === 1 ? "Documento atualizado." : "Documentos atualizados.", error: false };
}

export async function createMember(_previous: MemberResult, form: FormData): Promise<MemberResult> {
  const admin = await requireAdmin();
  const input = z.object({ entity: z.coerce.number().int().positive(), name: displayName, position: z.string().trim().max(100), email: z.email().max(254) }).safeParse({
    entity: form.get("entity"),
    name: form.get("name"),
    position: String(form.get("position") ?? ""),
    email: String(form.get("email") ?? "").trim().toLowerCase(),
  });
  if (!input.success) return { error: "Confira a entidade, o nome e o e-mail do responsável." };

  const { entity, name, email, position } = input.data;
  let signer;
  try { signer = await resolveMemberSigner(form); }
  catch (error) { return { error: (error as Error).message }; }
  const password = registerMember(entity, name, email, admin.id, position || null, signer ?? null);
  if (!password) return { error: "O e-mail já está em uso ou a entidade não está disponível." };
  revalidatePath("/admin");
  return { password };
}

export async function updateMember(entity: number, id: number, _: MemberResult, form: FormData): Promise<MemberResult> {
  const admin = await requireAdmin();
  if (![entity, id].every(value => Number.isSafeInteger(value) && value > 0)) return { error: "Vínculo inválido." };
  if (form.get("operation") === "reset") {
    if (form.get("confirmReset") !== "on") return { error: "Confirme a redefinição da senha." };
    const password = resetMemberPassword(entity, id, admin.id);
    return password ? { password, message: "Senha redefinida." } : { error: "Responsável indisponível." };
  }
  const input = z.object({ name: displayName, position: z.string().trim().max(100), email: z.email().max(254) }).safeParse({
    name: form.get("name"),
    position: String(form.get("position") ?? ""),
    email: String(form.get("email") ?? "").trim().toLowerCase(),
  });
  if (!input.success) return { error: "Confira o nome, o e-mail e o cargo do responsável." };
  let signer;
  try { signer = await resolveMemberSigner(form); }
  catch (error) { return { error: (error as Error).message }; }
  const result = changeMember(entity, id, input.data.name, input.data.email, admin.id, input.data.position || null, signer);
  if (!result.error) revalidatePath("/admin");
  return result;
}
