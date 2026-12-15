import { expect, test, type Page } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../lib/password.mjs";

test("administrador cria entidade e vincula responsável com acesso restrito", async ({ page, browser }) => {
  const password = randomBytes(18).toString("base64url");
  const db = new DatabaseSync(process.env.DATA_FILE!);
  db.prepare("INSERT INTO administrators(email,password) VALUES (?,?)")
    .run("admin@example.test", hashPassword(password));
  db.close();

  await page.goto("/admin");
  await expect(page).toHaveURL(/\/entrar$/);
  await page.getByLabel("E-mail").fill("admin@example.test");
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Administração geral" })).toBeVisible();

  await page.getByLabel("Nome da entidade").fill("Associação Teste Admin");
  await page.getByRole("button", { name: "Cadastrar entidade" }).click();
  await expect(page.getByText("Entidade cadastrada.")).toBeVisible();
  const select = page.getByRole("combobox", { name: "Entidade", exact: true });
  await select.selectOption({ label: "Associação Teste Admin" });
  await page.getByLabel("Nome do responsável").fill("Responsável de Teste");
  await page.getByLabel("E-mail do responsável").fill("vinculado@example.test");
  await page.getByRole("button", { name: "Vincular responsável" }).click();
  const credential = page.locator("code");
  await expect(credential).toHaveText(/^[A-Za-z0-9_-]{24}$/);

  const member = await browser.newPage();
  await member.goto("/entrar");
  await member.getByLabel("E-mail").fill("vinculado@example.test");
  await member.getByLabel("Senha", { exact: true }).fill(await credential.innerText());
  await member.getByRole("button", { name: "Entrar" }).click();
  await expect(member).toHaveURL(/\/alterar-senha$/);
  await member.goto("/painel");
  await expect(member).toHaveURL(/\/alterar-senha$/);
  const memberPassword = randomBytes(18).toString("base64url");
  await changeTemporary(member, memberPassword);
  await loginAs(member, "vinculado@example.test", memberPassword);
  await expect(member.getByRole("heading", { name: "Associação Teste Admin" })).toBeVisible();

  await member.goto("/admin");
  await expect(member).toHaveURL(/\/painel$/);
  await expect(member.getByRole("button", { name: "Cadastrar entidade" })).toHaveCount(0);

  await page.reload();
  await expect(page.locator("code")).toHaveCount(0);
  const creation = page.getByRole("button", { name: "Cadastrar entidade" });
  await page.getByLabel("Nome da entidade", { exact: true }).filter({ visible: true }).fill("Nome já usado");
  await creation.click();
  await expect(page.locator("summary").filter({ hasText: "Nome já usado" })).toBeVisible();
  const entity = page.locator("details").filter({
    has: page.locator("summary").filter({ hasText: "Associação Teste Admin" }),
  });
  const edit = entity.getByRole("button", { name: "Editar", exact: true });
  await expect(edit).not.toBeVisible();
  await entity.locator("summary").filter({ hasText: "Associação Teste Admin" }).click();
  await expect(page.getByText("Responsável de Teste", { exact: true })).toBeVisible();
  await expect(edit).toBeVisible();
  await edit.click();
  const dialog = page.getByRole("dialog", { name: "Editar entidade" });
  await expect(dialog).toBeVisible();
  const name = dialog.getByLabel("Nome da entidade");
  await expect(name).toHaveValue("Associação Teste Admin");
  await name.fill("Nome já usado");
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(dialog.getByRole("alert")).toContainText("esse nome já está em uso");
  await name.fill("Associação Atualizada");
  await dialog.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Entidade atualizada.", { exact: true })).toBeVisible();
  await expect(page.getByText("Responsável de Teste", { exact: true })).toBeVisible();
  await member.reload();
  await expect(member.getByRole("heading", { name: "Associação Atualizada" })).toBeVisible();

  await dialog.getByLabel("Exercício do repasse").fill("2025");
  await dialog.getByLabel("Valor anual").fill("-1");
  await dialog.getByRole("button", { name: "Salvar repasse" }).click();
  await expect(dialog.getByRole("alert")).toContainText("um valor válido");
  await dialog.getByLabel("Valor anual").fill("120.000,50");
  await dialog.getByRole("button", { name: "Salvar repasse" }).click();
  await expect(dialog.getByText("Valor repassado atualizado.")).toBeVisible();
  await dialog.getByLabel("Exercício do documento").fill("2025");
  await dialog.getByLabel("Link do documento").fill("javascript:alert(1)");
  await dialog.getByRole("button", { name: "Salvar documento" }).click();
  await expect(dialog.getByRole("alert")).toContainText("endereço válido");
  await dialog.getByLabel("Título do documento").fill("Emenda impositiva municipal");
  await dialog.getByLabel("Link do documento").fill("https://example.test/lei");
  await dialog.getByRole("button", { name: "Salvar documento" }).click();
  await expect(dialog.getByText("Documento atualizado.")).toBeVisible();
  await dialog.getByRole("button", { name: "+ Adicionar documento" }).click();
  await expect(dialog.getByLabel("Título do documento 2")).toBeFocused();
  await dialog.getByLabel("Título do documento 2").fill("Lei municipal");
  await dialog.getByLabel("Link do documento 2").fill("https://example.test/lei-municipal");
  await dialog.getByRole("button", { name: "Salvar documentos" }).click();
  await expect(dialog.getByText("Documentos atualizados.")).toBeVisible();

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGMMtvrLwMDAxAAGABH4AY6mtO3aAAAAAElFTkSuQmCC", "base64");
  const logoPicker = dialog.getByLabel("Arquivo da logo");
  await logoPicker.setInputFiles({
    name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
  });
  await dialog.getByRole("button", { name: "Salvar logo" }).click();
  await expect(dialog.getByRole("alert")).toContainText("PNG, JPEG ou WebP");
  await logoPicker.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  await dialog.getByRole("button", { name: "Salvar logo" }).click();
  await expect(dialog.getByText("Logo atualizada.")).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto("/");
  await visitor.getByRole("link", { name: "Associação Atualizada" }).click();
  await expect(visitor.getByLabel("Exercício")).toHaveValue("2025");
  await expect(visitor.getByLabel("Mês")).toHaveValue("");
  await expect(visitor.getByRole("heading", { name: "Valor Repassado pelo Município" })).toBeVisible();
  await expect(visitor.getByText(/R\$\s*120\.000,50/)).toBeVisible();
  await expect(visitor.getByRole("heading", { name: "Base legal e origem do recurso" })).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Emenda impositiva municipal" })).toHaveAttribute("href", "https://example.test/lei");
  await expect(visitor.getByRole("link", { name: "Lei municipal" })).toHaveAttribute("href", "https://example.test/lei-municipal");
  const logo = visitor.locator(".entity-heading img");
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  const optimizedUrl = new URL((await logo.getAttribute("src"))!, visitor.url());
  expect(optimizedUrl.pathname).toBe("/_next/image");
  const originalUrl = optimizedUrl.searchParams.get("url")!;
  const logoResponse = await visitor.request.get(originalUrl);
  expect(logoResponse.headers()["content-type"]).toBe("image/png");
  expect(logoResponse.headers()["cache-control"]).toContain("immutable");
  expect(await logoResponse.body()).toEqual(png);
  await member.getByRole("button", { name: "Editar entidade" }).click();
  const replacement = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGPkVbVlYGBgYgADAAUuAHMRd4nqAAAAAElFTkSuQmCC", "base64");
  await member.getByLabel("Arquivo da logo").setInputFiles({ name: "nova.png", mimeType: "image/png", buffer: replacement });
  await member.getByRole("button", { name: "Salvar logo" }).click();
  await expect(member.getByText("Logo atualizada.")).toBeVisible();
  expect((await visitor.request.get(originalUrl)).status()).toBe(404);
  await visitor.reload();
  const refreshed = new URL((await logo.getAttribute("src"))!, visitor.url()).searchParams.get("url")!;
  expect(refreshed).not.toBe(originalUrl);
  expect(await (await visitor.request.get(refreshed)).body()).toEqual(replacement);
  await expect(member.getByRole("button", { name: "Salvar documento" })).toHaveCount(0);

  await dialog.getByRole("button", { name: "Redefinir senha" }).click();
  await dialog.getByRole("checkbox", { name: /Confirmo/ }).check();
  await dialog.getByRole("button", { name: "Gerar senha temporária" }).click();
  await expect(dialog.getByText("Senha redefinida.")).toBeVisible();
  const temporary = await dialog.locator("code").innerText();
  await member.goto("/painel");
  await expect(member).toHaveURL(/\/entrar$/);
  await loginAs(member, "vinculado@example.test", memberPassword);
  await expect(member.getByText(/Acesso indisponível/)).toBeVisible();
  await loginAs(member, "vinculado@example.test", temporary);
  await expect(member).toHaveURL(/\/alterar-senha$/);
  await changeTemporary(member, memberPassword);
  await loginAs(member, "vinculado@example.test", temporary);
  await expect(member.getByText(/Acesso indisponível/)).toBeVisible();
  await loginAs(member, "vinculado@example.test", memberPassword);
  await expect(member).toHaveURL(/\/painel$/);

  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await dialog.getByLabel("Nome do responsável").fill("Novo responsável");
  await dialog.getByLabel("E-mail do responsável").fill("substituto@example.test");
  await dialog.getByRole("button", { name: "Salvar responsável" }).click();
  await expect(dialog.getByText("Responsável substituído.")).toBeVisible();
  const successorPassword = await dialog.locator("code").innerText();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(page.locator("code")).toHaveCount(0);
  await expect(page.getByText("substituto@example.test", { exact: true })).toBeVisible();
  await member.goto("/painel");
  await expect(member).toHaveURL(/\/entrar$/);
  await loginAs(member, "vinculado@example.test", memberPassword);
  await expect(member.getByText(/Acesso indisponível/)).toBeVisible();
  await loginAs(member, "substituto@example.test", successorPassword);
  await expect(member).toHaveURL(/\/alterar-senha$/);
});

async function loginAs(page: Page, email: string, password: string) {
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
}

async function changeTemporary(page: Page, password: string) {
  await page.getByLabel("Nova senha", { exact: true }).fill(password);
  await page.getByLabel("Confirmar nova senha").fill(password);
  await page.getByRole("button", { name: "Alterar senha" }).click();
  await expect(page).toHaveURL(/\/entrar\?senha=alterada$/);
}
