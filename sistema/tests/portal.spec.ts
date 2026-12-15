import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { hashPassword } from "../lib/password.mjs";

test("publica, substitui, filtra e remove lançamento", async ({ page, browser }) => {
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
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page.getByRole("heading", { name: "Entidade Piloto" })).toBeVisible();
  await page.getByRole("combobox", { name: "Credor", exact: true }).fill("Ótica Piloto");
  await page.getByRole("spinbutton", { name: "Exercício" }).fill("2026");
  await page.getByLabel("Mês de referência").selectOption("3");
  await page.getByLabel("Número da nota").fill("001");
  await page.getByLabel("Data de emissão").fill("2026-04-03");
  await page.getByLabel("Valor custeado").fill("125,50");
  await page.getByLabel("Descrição da despesa").fill("Material para atendimento");
  await page.getByLabel("Nota fiscal (PDF").setInputFiles({
    name: "nota.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n"),
  });
  await page.getByRole("button", { name: "Salvar e publicar" }).click();
  await expect(page.getByText("Anexe uma nota fiscal em PDF de até 5 MB.")).toBeVisible();

  await page.getByRole("combobox", { name: "Credor", exact: true }).fill("Ótica Piloto");
  await page.getByRole("spinbutton", { name: "Exercício" }).fill("2026");
  await page.getByLabel("Mês de referência").selectOption("3");
  await page.getByLabel("Número da nota").fill("001");
  await page.getByLabel("Data de emissão").fill("2026-04-03");
  await page.getByLabel("Valor custeado").fill("125,50");
  await page.getByLabel("Descrição da despesa").fill("Material para atendimento");
  await page.getByLabel("Nota fiscal (PDF").setInputFiles({
    name: "nota.pdf", mimeType: "application/pdf",
    buffer: Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n"),
  });
  await page.getByRole("button", { name: "Salvar e publicar" }).click();
  await expect(page.getByRole("status")).toHaveText("Lançamento publicado.");
  await page.getByText("Ótica Piloto · NF 001").click();
  const url = (await page.getByRole("link", { name: /Visualizar nota/ }).getAttribute("href"))!;
  const visitor = await browser.newPage();
  await visitor.goto("/");
  await visitor.getByRole("link", { name: "Entidade Piloto" }).click();
  expect((await visitor.request.get(url)).status()).toBe(200);
  expect((await visitor.request.get(url + "?visualizar=1")).status()).toBe(200);
  await page.getByText("Substituir documento do lançamento").click();
  const replacementPdf = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n");
  await page.getByLabel("Novo documento (PDF").setInputFiles({ name: "nota-corrigida.pdf", mimeType: "application/pdf", buffer: replacementPdf });
  await page.getByRole("button", { name: "Salvar novo documento" }).click();
  await expect(page.getByRole("status")).toHaveText("Documento substituído.");
  expect(await (await visitor.request.get(url)).body()).toEqual(replacementPdf);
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

  const removal = page.getByText("Remover lançamento", { exact: true });
  if (!await removal.isVisible()) await page.getByText("Ótica Piloto · NF 001").click();
  await removal.click();
  await page.getByLabel("Motivo da remoção").fill("Remoção durante o teste");
  await page.getByLabel("Confirmo a remoção deste lançamento.").check();
  await page.getByRole("button", { name: "Confirmar remoção" }).click();
  await expect(page.getByRole("status")).toHaveText("Lançamento removido.");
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

test("busca e pagina os lançamentos sem limpar o formulário", async ({ page }) => {
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const password = randomBytes(18).toString("base64url");
  const entity = db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Paginação").lastInsertRowid;
  const creditor = db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entity, "Crédito da Paginação").lastInsertRowid;
  db.prepare("INSERT INTO users(entity_id,email,password) VALUES (?,?,?)").run(entity, "paginacao@example.test", hashPassword(password));
  const insert = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf)
    VALUES (?,?,2026,11,?,?,100,'Lançamento de teste',?)`);
  for (let day = 11; day >= 1; day--) {
    insert.run(entity, creditor, "P" + day, "2026-11-" + String(day).padStart(2, "0"), Buffer.from("%PDF-1.4\n%%EOF\n"));
  }
  db.close();

  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill("paginacao@example.test");
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  const pagination = page.getByRole("navigation", { name: "Paginação dos lançamentos" });
  const rows = page.locator(".recent-item > summary");
  await expect(pagination).toContainText("1 de 2");
  await expect(rows).toHaveCount(10);
  await expect(rows.first()).toContainText("NF P11");
  await page.getByLabel("Número da nota").fill("Em digitação");
  const filters = page.getByRole("form", { name: "Filtros dos lançamentos" });
  await filters.getByLabel("Buscar lançamentos").fill("credito da paginacao");
  await filters.getByLabel("Exercício").selectOption("2026");
  await filters.getByRole("combobox", { name: "Mês", exact: true }).selectOption("11");
  await filters.getByLabel("Situação").selectOption("draft");
  await filters.getByRole("button", { name: "Filtrar" }).click();
  await expect(page.getByText("11 lançamentos encontrados")).toBeVisible();
  await pagination.getByRole("link", { name: "Próxima página" }).click();
  await expect(pagination).toContainText("2 de 2");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("NF P1");
  await expect(page.getByLabel("Número da nota")).toHaveValue("Em digitação");
  await pagination.getByRole("link", { name: "Página anterior" }).click();
  await expect(pagination).toContainText("1 de 2");
  await expect(filters.getByLabel("Buscar lançamentos")).toHaveValue("credito da paginacao");
  await filters.getByLabel("Buscar lançamentos").fill("P11");
  await filters.getByRole("button", { name: "Filtrar" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("NF P11");
  await filters.getByLabel("Situação").selectOption("published");
  await filters.getByRole("button", { name: "Filtrar" }).click();
  await expect(page.getByText("Nenhum lançamento corresponde aos filtros.")).toBeVisible();
  await filters.getByRole("link", { name: "Limpar filtros" }).click();
  await expect(rows).toHaveCount(10);
  await expect(filters.getByLabel("Buscar lançamentos")).toHaveValue("");
  await expect(page.getByLabel("Número da nota")).toHaveValue("Em digitação");
});

test("mostra todos os termos por padrão e preserva filtros na paginação pública", async ({ page }) => {
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const entity = db.prepare("INSERT INTO entities(name) VALUES ('Entidade Dois Termos') RETURNING id").get()!.id as number;
  const creditor = db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?) RETURNING id");
  const term = db.prepare("INSERT INTO funding_terms(entity_id,year,number,title,cents) VALUES (?,2026,?,?,?)");
  term.run(entity, "014/2026", "Assistência Social", 40000000);
  term.run(entity, "064/2026", "Fomento municipal", 50000000);
  db.exec("INSERT INTO administrators(email,password) VALUES ('repasses@example.test','hash-teste')");
  db.prepare(`INSERT INTO municipal_transfers(entity_id,year,cents,updated_by)
    SELECT ?,2026,85000000,id FROM administrators WHERE email='repasses@example.test'`).run(entity);
  const expense = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf,status,funding_term)
    VALUES (?,?,2026,10,?,'2026-10-01',10000,?,?,'published',?)`);
  for (let n = 1; n <= 22; n++) {
    const id = creditor.get(entity, "Fornecedor " + String(n).padStart(2, "0"))!.id as number;
    expense.run(entity, id, String(n), "Despesa " + n, Buffer.from("%PDF-1.4\n%%EOF"), n === 22 ? "064/2026" : "014/2026");
    if (n === 10) expense.run(entity, id, "extra", "Complemento", Buffer.from("%PDF-1.4\n%%EOF"), "014/2026");
  }
  db.close();

  await page.goto("/?entidade=" + entity);
  await expect(page.getByLabel("Termo de fomento")).toHaveValue("");
  await expect(page.getByText(/22 credor\(es\) · 23 lançamento\(s\)/)).toBeVisible();
  await expect(page.locator(".municipal-transfer strong")).toHaveText(/R\$\s*850\.000,00/);
  await expect(page.locator(".creditor-row")).toHaveCount(10);
  await expect(page.locator(".creditor-row").filter({ hasText: "Fornecedor 10" }).locator(".entries li")).toHaveCount(2);
  await page.getByLabel("Termo de fomento").selectOption("014/2026");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();
  await expect(page.getByText(/21 credor\(es\) · 22 lançamento\(s\)/)).toBeVisible();
  await page.getByRole("link", { name: "Próxima" }).click();
  await expect(page.getByLabel("Termo de fomento")).toHaveValue("014/2026");
  await expect(page.getByText("Página 2 de 3")).toBeVisible();
  await expect(page.locator(".municipal-transfer strong")).toHaveText(/R\$\s*850\.000,00/);
  await expect(page.locator(".creditor-row")).toHaveCount(10);
  await expect(page.locator(".creditor-row").filter({ hasText: "Fornecedor 10" })).toHaveCount(0);
});
