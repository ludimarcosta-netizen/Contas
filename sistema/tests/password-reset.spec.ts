import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../lib/password.mjs";

test("revela a senha e redefine o acesso com um código de uso único", async ({ page, browser }) => {
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const email = "recuperacao@example.test";
  const original = "Senha original de teste";
  const replacement = "Nova senha de teste";
  db.exec("INSERT INTO entities(name) VALUES ('Entidade Recuperação')");
  db.prepare("INSERT INTO users(entity_id,email,password) SELECT id,?,? FROM entities WHERE name='Entidade Recuperação'")
    .run(email, hashPassword(original));
  db.close();

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  const password = page.getByLabel("Senha", { exact: true });
  await password.fill(original);
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/painel/);

  const recovery = await browser.newPage();
  await recovery.goto("/entrar");
  await recovery.getByRole("link", { name: "Esqueci minha senha" }).click();
  await recovery.getByLabel("E-mail cadastrado").fill(email);
  await recovery.getByRole("button", { name: "Enviar código" }).click();
  await expect(recovery.getByRole("status")).toContainText("Se houver uma conta ativa");
  const mailFile = process.env.DATA_FILE + ".reset-mail";
  await expect.poll(async () => readFile(mailFile, "utf8").catch(() => "")).toContain(email);
  const mail = JSON.parse(await readFile(mailFile, "utf8"));
  const code = mail.body.content.match(/\b\d{8}\b/)?.[0];
  expect(code).toBeTruthy();

  async function submit(value: string) {
    await recovery.getByLabel("Código de 8 dígitos").fill(value);
    await recovery.getByLabel("Nova senha", { exact: true }).fill(replacement);
    await recovery.getByLabel("Confirme a nova senha").fill(replacement);
    await recovery.getByRole("button", { name: "Redefinir senha" }).click();
  }
  await submit(code === "00000000" ? "00000001" : "00000000");
  await expect(recovery.getByRole("alert").filter({ hasText: "Código inválido" })).toBeVisible();
  await submit(code!);
  await expect(recovery).toHaveURL(/\/entrar\?senha=alterada/);
  await page.goto("/painel");
  await expect(page).toHaveURL(/\/entrar$/);

  await recovery.getByRole("link", { name: "Esqueci minha senha" }).click();
  await recovery.getByLabel("E-mail cadastrado").fill(email);
  await submit(code!);
  await expect(recovery.getByRole("alert").filter({ hasText: "Código inválido" })).toBeVisible();
  await recovery.goto("/entrar");
  await recovery.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(recovery.getByRole("button", { name: "Ocultar senha" })).toBeVisible();
  await recovery.getByLabel("E-mail").fill(email);
  await recovery.getByLabel("Senha", { exact: true }).fill(replacement);
  await recovery.getByRole("button", { name: "Entrar" }).click();
  await expect(recovery).toHaveURL(/\/painel/);
  await recovery.close();
});
