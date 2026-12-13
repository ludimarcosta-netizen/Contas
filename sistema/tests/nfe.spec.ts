import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../lib/password.mjs";

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe" versao="4.00">
  <NFe><infNFe versao="4.00">
    <ide><mod>55</mod><nNF>427</nNF><dhEmi>2026-06-30T23:14:00-03:00</dhEmi></ide>
    <emit><xNome>Comércio de Teste LTDA</xNome></emit>
    <total><ICMSTot><vNF>380.50</vNF></ICMSTot></total>
  </infNFe></NFe>
</nfeProc>`;

test("importa XML de NF-e, preserva o período e registra só o valor custeado", async ({ page }) => {
  const password = randomBytes(18).toString("base64url");
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const entity = db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Importação").lastInsertRowid;
  db.prepare("INSERT INTO users(entity_id,email,password) VALUES (?,?,?)")
    .run(entity, "importacao@example.test", hashPassword(password));
  db.close();

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("importacao@example.test");
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Entidade Importação" })).toBeVisible();
  await page.getByRole("spinbutton", { name: "Exercício" }).fill("2025");
  await page.getByLabel("Mês de referência").selectOption("3");
  const creditor = page.getByRole("combobox", { name: "Credor", exact: true });
  const upload = page.locator('input[accept=".xml,application/xml,text/xml"]');
  const selectXml = (text: string) => upload.setInputFiles({
    name: "nota.xml", mimeType: "application/xml", buffer: Buffer.from(text),
  });
  await selectXml(xml.replace("<mod>55</mod>", "<mod>65</mod>"));
  await expect(page.getByText("Selecione o XML completo de uma NF-e modelo 55.")).toBeVisible();
  await expect(creditor).toHaveValue("");

  await selectXml(xml);
  await expect(page.getByText(/R\$\s*380,50/)).toBeVisible();
  await expect(creditor).toHaveValue("");
  await page.getByRole("button", { name: "Usar dados da nota" }).click();
  await expect(creditor).toHaveValue("Comércio de Teste LTDA");
  await expect(page.getByLabel("Número da nota")).toHaveValue("427");
  await expect(page.getByLabel("Data de emissão")).toHaveValue("2026-06-30");
  await expect(page.getByRole("spinbutton", { name: "Exercício" })).toHaveValue("2025");
  await expect(page.getByLabel("Mês de referência")).toHaveValue("3");
  await expect(page.getByLabel("Valor custeado")).toHaveValue("");
  const fitsViewport = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  expect(await fitsViewport()).toBe(true);
  await page.setViewportSize({ width: 1440, height: 940 });
  expect(await fitsViewport()).toBe(true);

  await page.getByLabel("Valor custeado").fill("125,00");
  await page.getByLabel("Descrição da despesa").fill("Despesa parcialmente custeada");
  await page.getByLabel("Nota fiscal (PDF").setInputFiles({
    name: "nota.pdf", mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
  });
  await page.getByRole("button", { name: "Salvar e publicar" }).click();
  await expect(page.getByText("Lançamento publicado.")).toBeVisible();
  const recent = page.locator("summary").filter({ hasText: "Comércio de Teste LTDA · NF 427" });
  await expect(recent).toContainText(/Março\/2025 · R\$\s*125,00/);
});
