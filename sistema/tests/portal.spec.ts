import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../lib/password.mjs";

test("lança, protege, publica, filtra e retira nota fiscal pelo portal", async ({ page, browser }) => {
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const password = randomBytes(18).toString("base64url");
  const hash = hashPassword(password);
  db.exec("INSERT INTO entities(name) VALUES ('Entidade Piloto'), ('Outra Entidade')");
  const user = db.prepare("INSERT INTO users(entity_id,email,password) VALUES (?,?,?)");
  const pilot = db.prepare("SELECT id FROM entities WHERE name = ?").get("Entidade Piloto") as { id: number };
  const otherEntity = db.prepare("SELECT id FROM entities WHERE name = ?").get("Outra Entidade") as { id: number };
  user.run(pilot.id, "piloto@example.test", hash);
  user.run(otherEntity.id, "outra@example.test", hash);
  db.close();

  await page.goto("/painel");
  await expect(page).toHaveURL(/\/entrar$/);
  await page.getByLabel("E-mail").fill("piloto@example.test");
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Entidade Piloto" })).toBeVisible();
  await page.getByRole("combobox", { name: "Credor", exact: true }).fill("Ótica Piloto");
  await page.getByLabel("Exercício").fill("2026");
  await page.getByLabel("Mês de referência").selectOption("3");
  await page.getByLabel("Número da nota").fill("001");
  await page.getByLabel("Data de emissão").fill("2026-04-03");
  await page.getByLabel("Valor custeado").fill("125,50");
  await page.getByLabel("Descrição da despesa").fill("Material para atendimento");
  await page.getByLabel("Nota fiscal (PDF").setInputFiles({
    name: "nota.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  });
  await page.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByText("Anexe uma nota fiscal em PDF de até 5 MB.")).toBeVisible();

  await page.getByRole("combobox", { name: "Credor", exact: true }).fill("Ótica Piloto");
  await page.getByLabel("Exercício").fill("2026");
  await page.getByLabel("Mês de referência").selectOption("3");
  await page.getByLabel("Número da nota").fill("001");
  await page.getByLabel("Data de emissão").fill("2026-04-03");
  await page.getByLabel("Valor custeado").fill("125,50");
  await page.getByLabel("Descrição da despesa").fill("Material para atendimento");
  await page.getByLabel("Nota fiscal (PDF").setInputFiles({
    name: "nota.pdf", mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
  });
  await page.getByRole("button", { name: "Salvar rascunho" }).click();
  await expect(page.getByRole("status")).toHaveText("Rascunho salvo.");
  await page.getByText("Ótica Piloto · NF 001").click();
  const url = (await page.getByRole("link", { name: /Visualizar nota/ }).getAttribute("href"))!;
  const visitor = await browser.newPage();
  await visitor.goto("/");
  await visitor.getByRole("link", { name: "Entidade Piloto" }).click();
  await expect(visitor.getByText("Nenhuma despesa publicada para estes filtros.")).toBeVisible();
  expect((await visitor.request.get(url)).status()).toBe(404);
  expect((await visitor.request.get(url + "?visualizar=1")).status()).toBe(404);

  const other = await browser.newPage();
  await other.goto("/entrar");
  await other.getByLabel("E-mail").fill("outra@example.test");
  await other.getByLabel("Senha").fill(password);
  await other.getByRole("button", { name: "Entrar" }).click();
  await expect(other.getByRole("heading", { name: "Outra Entidade" })).toBeVisible();
  expect((await other.request.get(url)).status()).toBe(404);

  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Publicar despesa" }).click();
  await expect(page.getByRole("status")).toHaveText("Despesa publicada.");
  await visitor.reload();
  await expect(visitor.getByLabel("Exercício")).toHaveValue("2026");
  await expect(visitor.getByLabel("Mês")).toHaveValue("");
  await visitor.getByLabel("Exercício").selectOption("2026");
  await visitor.getByLabel("Mês").selectOption("4");
  await visitor.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(visitor.getByText("Nenhuma despesa publicada para estes filtros.")).toBeVisible();
  await visitor.getByLabel("Mês").selectOption("3");
  await visitor.getByLabel("Credor").fill("otica");
  await visitor.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(visitor.getByText("1 credor(es) · 1 lançamento(s)")).toBeVisible();
  await visitor.getByText("Ótica Piloto").click();
  await expect(visitor.getByText("Material para atendimento")).toBeVisible();
  await expect(visitor.getByRole("link", { name: /Nota fiscal 001/ })).toBeVisible();
  const currentPage = visitor.url();
  await visitor.getByRole("link", { name: /Nota fiscal 001/ }).click();
  const preview = visitor.getByRole("dialog", { name: /Nota fiscal 001/ });
  await expect(preview).toBeVisible();
  await expect(preview.locator("iframe")).toHaveAttribute("src", url + "?visualizar=1");
  await expect(preview.getByRole("link", { name: "Baixar PDF" })).toHaveAttribute("href", url);
  expect((await visitor.request.get(url + "?visualizar=1")).headers()["content-disposition"]).toMatch(/^inline/);
  await visitor.keyboard.press("Escape");
  await expect(preview).not.toBeVisible();
  await expect(visitor).toHaveURL(currentPage);
  await expect(visitor.getByRole("link", { name: /Nota fiscal 001/ })).toBeFocused();
  const file = await visitor.request.get(url);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toBe("application/pdf");
  expect(file.headers()["content-disposition"]).toMatch(/^attachment/);

  const reason = page.getByLabel("Justificativa da retirada");
  if (!await reason.isVisible()) await page.getByText("Ótica Piloto · NF 001").click();
  await reason.fill("Retirada durante o teste");
  await page.getByRole("button", { name: "Retirar publicação" }).click();
  await expect(page.getByRole("status")).toHaveText("Publicação retirada.");
  expect((await visitor.request.get(url)).status()).toBe(404);
  expect((await visitor.request.get(url + "?visualizar=1")).status()).toBe(404);
});






test("abre no exercício publicado mais recente com todos os meses e permite limpar o período", async ({ page }) => {
  const db = new DatabaseSync(process.env.DATA_FILE!);
  try {
    const entity = db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Período").lastInsertRowid;
    const creditor = db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entity, "Credor Período").lastInsertRowid;
    const insert = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf,status)
      VALUES (?,?,?,?,?,'2025-01-01',100,?,x'25504446',?)`);
    insert.run(entity, creditor, 2024, 12, "1", "Exercício anterior", "published");
    insert.run(entity, creditor, 2025, 2, "2", "Mês anterior", "published");
    insert.run(entity, creditor, 2025, 6, "3", "Mês publicado mais recente", "published");
    insert.run(entity, creditor, 2025, 12, "4", "Mês retirado", "withdrawn");
    insert.run(entity, creditor, 2026, 12, "5", "Ano seguinte em rascunho", "draft");
    await page.goto("/?entidade=" + entity);
  } finally {
    db.close();
  }

  await expect(page.getByLabel("Exercício")).toHaveValue("2025");
  await expect(page.getByLabel("Mês")).toHaveValue("");
  await expect(page.getByText("1 credor(es) · 2 lançamento(s)")).toBeVisible();
  await page.getByRole("link", { name: "Limpar", exact: true }).click();
  await expect(page.getByLabel("Exercício")).toHaveValue("");
  await expect(page.getByLabel("Mês")).toHaveValue("");
  await expect(page.getByText("1 credor(es) · 3 lançamento(s)")).toBeVisible();
});

test("pagina o painel em dez lançamentos sem limpar o formulário", async ({ page }) => {
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const password = randomBytes(18).toString("base64url");
  const entity = db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Paginação").lastInsertRowid;
  const creditor = db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entity, "Credor da Paginação").lastInsertRowid;
  db.prepare("INSERT INTO users(entity_id,email,password) VALUES (?,?,?)").run(entity, "paginacao@example.test", hashPassword(password));
  const insert = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf)
    VALUES (?,?,2026,11,?,?,100,'Lançamento de teste',?)`);
  for (let day = 11; day >= 1; day--) {
    insert.run(entity, creditor, "P" + day, "2026-11-" + String(day).padStart(2, "0"), Buffer.from("%PDF-1.4\n%%EOF\n"));
  }
  db.close();

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("paginacao@example.test");
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  const pagination = page.getByRole("navigation", { name: "Paginação dos lançamentos" });
  const rows = page.locator(".recent-item summary");
  await expect(pagination).toContainText("1 de 2");
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText("NF P11");
  await page.getByLabel("Número da nota").fill("Em digitação");
  await pagination.getByRole("link", { name: "Próxima página" }).click();
  await expect(pagination).toContainText("2 de 2");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("NF P1");
  await expect(page.getByLabel("Número da nota")).toHaveValue("Em digitação");
  await pagination.getByRole("link", { name: "Página anterior" }).click();
  await expect(pagination).toContainText("1 de 2");
});
