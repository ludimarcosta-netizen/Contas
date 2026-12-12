"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { changeMember, registerEntity, registerMember, renameEntity, resetMemberPassword } from "../../lib/admin";
import { requireAdmin } from "../../lib/auth";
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
  const address = z.string().trim().max(2048).safeParse(form.get("url"));
  const url = address.success ? URL.parse(address.data) : null;
  if (!year.success || !url || !["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    return { message: "Informe o exercício e um endereço válido que comece com http:// ou https://.", error: true };
  }
  if (!Number.isSafeInteger(id) || id < 1 || !saveMunicipalAuthorization(id, year.data, url.href, admin.id)) {
    return { message: "Entidade indisponível.", error: true };
  }
  revalidatePath("/admin");
  revalidatePath("/");
  return { message: "Link autorizativo atualizado.", error: false };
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
  const password = registerMember(entity, name, email, admin.id, position || null);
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
  const result = changeMember(entity, id, input.data.name, input.data.email, admin.id, input.data.position || null);
  if (!result.error) revalidatePath("/admin");
  return result;
}
