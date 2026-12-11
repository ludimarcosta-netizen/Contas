import { expect, test } from "@playwright/test";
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
  await page.getByLabel("Senha").fill(password);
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
  await member.getByLabel("Senha").fill(await credential.innerText());
  await member.getByRole("button", { name: "Entrar" }).click();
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
  await expect(page.getByText("Responsável de Teste")).toBeVisible();
  await expect(edit).toBeVisible();
  await edit.click();
  const name = entity.getByLabel("Nome da entidade");
  await expect(name).toHaveValue("Associação Teste Admin");
  await name.fill("Nome já usado");
  await entity.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(entity.getByRole("alert")).toContainText("esse nome já está em uso");
  await name.fill("Associação Atualizada");
  await entity.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByText("Entidade atualizada.", { exact: true })).toBeVisible();
  await expect(page.getByText("Responsável de Teste")).toBeVisible();
  await member.reload();
  await expect(member.getByRole("heading", { name: "Associação Atualizada" })).toBeVisible();

  const renamed = page.locator("details").filter({
    has: page.locator("summary").filter({ hasText: "Associação Atualizada" }),
  });
  await renamed.getByLabel("Exercício do repasse").fill("2025");
  await renamed.getByLabel("Valor anual").fill("-1");
  await renamed.getByRole("button", { name: "Salvar repasse" }).click();
  await expect(renamed.getByRole("alert")).toContainText("um valor válido");
  await renamed.getByLabel("Valor anual").fill("120.000,50");
  await renamed.getByRole("button", { name: "Salvar repasse" }).click();
  await expect(renamed.getByText("Valor repassado atualizado.")).toBeVisible();
  await renamed.getByLabel("Exercício do ato").fill("2025");
  await renamed.getByLabel("Link da lei ou do edital").fill("javascript:alert(1)");
  await renamed.getByRole("button", { name: "Salvar link autorizativo" }).click();
  await expect(renamed.getByRole("alert")).toContainText("endereço válido");
  await renamed.getByLabel("Link da lei ou do edital").fill("https://example.test/lei");
  await renamed.getByRole("button", { name: "Salvar link autorizativo" }).click();
  await expect(renamed.getByText("Link autorizativo atualizado.")).toBeVisible();

  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGMMtvrLwMDAxAAGABH4AY6mtO3aAAAAAElFTkSuQmCC", "base64");
  const logoPicker = renamed.getByLabel("Arquivo da logo");
  await logoPicker.setInputFiles({
    name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
  });
  await renamed.getByRole("button", { name: "Salvar logo" }).click();
  await expect(renamed.getByRole("alert")).toContainText("PNG, JPEG ou WebP");
  await logoPicker.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
  await renamed.getByRole("button", { name: "Salvar logo" }).click();
  await expect(renamed.getByText("Logo atualizada.")).toBeVisible();

  const visitor = await browser.newPage();
  await visitor.goto("/");
  await visitor.getByRole("link", { name: "Associação Atualizada" }).click();
  await expect(visitor.getByLabel("Exercício")).toHaveValue("2025");
  await expect(visitor.getByLabel("Mês")).toHaveValue("");
  await expect(visitor.getByRole("heading", { name: "Valor Repassado pelo Município" })).toBeVisible();
  await expect(visitor.getByText(/R\$\s*120\.000,50/)).toBeVisible();
  await expect(visitor.getByRole("link", { name: "Consultar lei ou edital" })).toHaveAttribute("href", "https://example.test/lei");
  const logoUrl = (await visitor.locator(".entity-heading img").getAttribute("src"))!;
  await expect.poll(() => visitor.locator(".entity-heading img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(2);
  const logoResponse = await visitor.request.get(logoUrl);
  expect(logoResponse.headers()["content-type"]).toBe("image/png");
  expect(await logoResponse.body()).toEqual(png);

  await member.locator("summary").filter({ hasText: "Logo da entidade" }).click();
  const replacement = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR4nGPkVbVlYGBgYgADAAUuAHMRd4nqAAAAAElFTkSuQmCC", "base64");
  await member.getByLabel("Arquivo da logo").setInputFiles({ name: "nova.png", mimeType: "image/png", buffer: replacement });
  await member.getByRole("button", { name: "Salvar logo" }).click();
  await expect(member.getByText("Logo atualizada.")).toBeVisible();
  expect(await (await visitor.request.get(logoUrl)).body()).toEqual(replacement);
  await expect(member.getByRole("button", { name: "Salvar link autorizativo" })).toHaveCount(0);
});
