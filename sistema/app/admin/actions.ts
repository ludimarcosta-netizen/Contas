"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { registerEntity, registerMember } from "../../lib/admin";
import { requireAdmin } from "../../lib/auth";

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

type MemberResult = { error?: string; password?: string };

export async function createMember(_previous: MemberResult, form: FormData): Promise<MemberResult> {
  await requireAdmin();
  const input = z.object({ entity: z.coerce.number().int().positive(), name: displayName, email: z.email().max(254) }).safeParse({
    entity: form.get("entity"),
    name: form.get("name"),
    email: String(form.get("email") ?? "").trim().toLowerCase(),
  });
  if (!input.success) return { error: "Confira a entidade, o nome e o e-mail do responsável." };

  const { entity, name, email } = input.data;
  const password = registerMember(entity, name, email);
  if (!password) return { error: "O e-mail já está em uso ou a entidade não está disponível." };
  revalidatePath("/admin");
  return { password };
}
