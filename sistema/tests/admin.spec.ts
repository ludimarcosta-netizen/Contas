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
  await page.locator("summary").filter({ hasText: "Associação Teste Admin" }).click();
  await expect(page.getByText("Responsável de Teste")).toBeVisible();
});
