"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { account } from "../../lib/auth";
import { readLogo, saveLogo } from "../../lib/logos";

type LogoResult = { message: string; error: boolean; revision?: string } | null;

export async function updateLogo(id: number, _previous: LogoResult, form: FormData): Promise<LogoResult> {
  const user = await account();
  if (!user) redirect("/entrar");
  if (!Number.isSafeInteger(id) || id < 1 || (user.role === "entity" && user.entity_id !== id)) {
    return { message: "Acesso à entidade indisponível.", error: true };
  }
  const logo = await readLogo(form.get("logo"));
  if (!logo) return { message: "Selecione uma imagem PNG, JPEG ou WebP válida de até 2 MB.", error: true };
  const revision = saveLogo(id, logo);
  if (!revision) return { message: "Entidade indisponível.", error: true };
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/painel");
  return { message: "Logo atualizada.", error: false, revision };
}
