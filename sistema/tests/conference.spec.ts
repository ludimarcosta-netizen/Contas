import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { hashPassword } from "../lib/password.mjs";

async function makePdf(label: string, extraPages = 0): Promise<Buffer> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage();
  page.drawText(label, { x: 48, y: 720, size: 12, font });
  for (let i = 0; i < extraPages; i += 1) {
    doc.addPage().drawText(`${label} - pag ${i + 2}`, { x: 48, y: 720, size: 12, font });
  }
  return Buffer.from(await doc.save());
}

test("gera índice de conferência por credor e parcela com todos os 13 avisos, exportação e controle de acesso", async ({ page, browser }) => {
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const password = hashPassword("Conferencia-123");

  const entityA = Number(db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Conferência Alfa").lastInsertRowid);
  const entityB = Number(db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Conferência Beta").lastInsertRowid);
  const adminEmail = "conf-admin@example.test";
  const adminId = Number(db.prepare("INSERT INTO administrators(email,password) VALUES (?,?)").run(adminEmail, password).lastInsertRowid);
  const userA = Number(db.prepare("INSERT INTO users(entity_id,email,password,name) VALUES (?,?,?,?)").run(entityA, "conf-a@example.test", password, "Resp Alfa").lastInsertRowid);

  // Exercício gerenciado, repasse menor que despesas, e termo menor que despesas (regra 10 e 11)
  db.prepare("INSERT INTO accounting_years(entity_id,year,opened_by) VALUES (?,2026,?)").run(entityA, userA);
  db.prepare("INSERT INTO municipal_transfers(entity_id,year,cents,updated_by) VALUES (?,2026,50000,?)").run(entityA, adminId);
  db.prepare("INSERT INTO funding_terms(entity_id,year,number,title,cents) VALUES (?,2026,'010/2026','Custeio Geral',40000)").run(entityA);

  // Parcelas reais: Outubro (1 mês) e Novembro-Dezembro (2 meses)
  db.prepare("INSERT INTO accounting_reports(entity_id,year,month,end_month,object,agreement,event_id,opened_by) VALUES (?,2026,10,10,'Parcela 10','10/2026',?,?)").run(entityA, randomUUID(), userA);
  db.prepare("INSERT INTO accounting_reports(entity_id,year,month,end_month,object,agreement,event_id,opened_by) VALUES (?,2026,11,12,'Parcela 11-12','10/2026',?,?)").run(entityA, randomUUID(), userA);

  // Credores (inclui nomes muito parecidos para regra 12)
  const credMain = Number(db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entityA, "Fornecedor Central").lastInsertRowid);
  const credSimilar = Number(db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entityA, "Fornecedor Central Ltda").lastInsertRowid);
  const credOther = Number(db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entityA, "Papelaria Horizonte").lastInsertRowid);
  const credEntityB = Number(db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entityB, "Fornecedor Central").lastInsertRowid);

  const pdfNota20 = await makePdf("NFS-e 20 - servico");
  const pdfRepetido = await makePdf("Documento repetido");
  const pdfIncompleto = await makePdf("DANFE Folha 1 de 2");
  const pdfComprovante = await makePdf("Comprovante bancario unico");
  const pdfNormalA = await makePdf("Nota normal A");
  const pdfNormalB = await makePdf("Nota normal B");
  const pdfNormalC = await makePdf("Nota normal C");
  const pdfNormalD = await makePdf("Nota normal D");

  const insertExpense = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf,status,document_type,funding_term)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);

  // 1) Regra 1 (Mesma nota em mais de uma parcela) + Regra 4 (mesma nota em outra entidade via pdf/doc)
  const idDup1 = Number(insertExpense.run(entityA, credMain, 2026, 10, "0020", "2026-10-15", 25000, "Atendimento outubro", pdfNota20, "published", "invoice", "010/2026").lastInsertRowid);
  const idDup2 = Number(insertExpense.run(entityA, credMain, 2026, 12, "NFS-e 20", "2026-12-01", 25000, "Atendimento dezembro", pdfNormalA, "published", "invoice", "010/2026").lastInsertRowid);
  insertExpense.run(entityB, credEntityB, 2026, 10, "20", "2026-10-15", 25000, "Lançamento cruzado outra entidade", pdfNota20, "published", "invoice", null);

  // 2) Regra 2 (Mesmo PDF em lançamentos distintos) + Regra 3 (Mesmo comprovante bancário) + Regra 5 (Folha 1 de 2)
  const idPdf1 = Number(insertExpense.run(entityA, credOther, 2026, 10, "51", "2026-10-10", 5000, "Material de expediente", pdfRepetido, "published", "invoice", null).lastInsertRowid);
  const idPdf2 = Number(insertExpense.run(entityA, credOther, 2026, 11, "55", "2026-11-10", 5000, "Outro item com PDF repetido", pdfRepetido, "published", "invoice", null).lastInsertRowid);
  insertExpense.run(entityA, credOther, 2026, 11, "387", "2026-11-12", 8000, "NF incompleta", pdfIncompleto, "published", "invoice", null);

  db.prepare("INSERT INTO accounting_receipts(expense_id,pdf,uploaded_by) VALUES (?,?,?)").run(idPdf1, pdfComprovante, userA);
  db.prepare("INSERT INTO accounting_receipts(expense_id,pdf,uploaded_by) VALUES (?,?,?)").run(idPdf2, pdfComprovante, userA);
  db.prepare("INSERT INTO accounting_receipts(expense_id,pdf,uploaded_by) VALUES (?,?,?)").run(idDup1, await makePdf("Comprovante 1"), userA);
  db.prepare("INSERT INTO accounting_receipts(expense_id,pdf,uploaded_by) VALUES (?,?,?)").run(idDup2, await makePdf("Comprovante 2"), userA);

  // 3) Regra 6 (Possível pagamento em dobro: mesmo credor, valor e data, nota diferente)
  insertExpense.run(entityA, credSimilar, 2026, 11, "101", "2026-11-20", 12000, "Compra A", pdfNormalB, "published", "invoice", null);
  insertExpense.run(entityA, credSimilar, 2026, 11, "102", "2026-11-20", 12000, "Compra B mesmo valor", pdfNormalC, "published", "invoice", null);

  // 4) Regra 7 (Emissão fora da parcela) + Regra 8 (Sequência numérica atípica)
  insertExpense.run(entityA, credOther, 2026, 10, "500", "2025-12-28", 3000, "Nota fora do período", pdfNormalD, "published", "invoice", null);
  insertExpense.run(entityA, credOther, 2026, 11, "400", "2026-11-25", 3100, "Nota menor emitida depois", await makePdf("Nota 400"), "published", "invoice", null);

  // 5) Regra 9 (Documento não fiscal) + Regra 10 (Rascunho + Retirada) + Regra 13 (Genérico S/N)
  insertExpense.run(entityA, credMain, 2026, 11, "S/N", "2026-11-05", 1500, "Boleto bancário sem número", await makePdf("Boleto"), "draft", "boleto", null);
  const idWithdrawn = Number(insertExpense.run(entityA, credMain, 2026, 10, "999", "2026-10-02", 900, "Despesa estornada", await makePdf("Retirada"), "withdrawn", "invoice", null).lastInsertRowid);
  db.prepare("INSERT INTO audit(expense_id,user_id,action,reason) VALUES (?,?,'withdrawn','Lançamento substituído')").run(idWithdrawn, userA);

  // Controle de acesso: anônimo e entidade não acessam conferência nem arquivos/exportação
  expect((await page.request.get("/admin/conferencia")).url()).toMatch(/\/entrar/);
  await page.goto("/admin/conferencia");
  await expect(page).toHaveURL(/\/entrar/);
  expect((await page.request.get("/admin/conferencia/exportar?formato=pdf")).status()).toBe(403);
  expect((await page.request.get(`/admin/conferencia/arquivo/${idDup1}?tipo=nota`)).status()).toBe(403);

  const entityPage = await browser.newPage();
  await entityPage.goto("/entrar");
  await entityPage.getByLabel("E-mail").fill("conf-a@example.test");
  await entityPage.getByLabel("Senha", { exact: true }).fill("Conferencia-123");
  await entityPage.getByRole("button", { name: "Entrar" }).click();
  await expect(entityPage).toHaveURL(/\/painel/);
  await entityPage.goto("/admin/conferencia");
  await expect(entityPage).toHaveURL(/\/painel/);
  expect((await entityPage.request.get("/admin/conferencia/exportar?formato=csv")).status()).toBe(403);
  await entityPage.close();

  // Acesso como administrador
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(adminEmail);
  await page.getByLabel("Senha", { exact: true }).fill("Conferencia-123");
  await page.getByRole("button", { name: "Entrar" }).click();
  await expect(page).toHaveURL(/\/admin/);
  await page.getByRole("link", { name: "Índice de conferência" }).click();
  await expect(page).toHaveURL(/\/admin\/conferencia/);

  // Filtra pela Entidade Alfa, exercício 2026
  await page.getByLabel("Entidade").selectOption(String(entityA));
  await page.getByLabel("Exercício").selectOption("2026");
  await page.getByRole("button", { name: "Aplicar filtros" }).click();

  // Parcela bimestral exibida corretamente (Novembro a dezembro de 2026)
  await expect(page.getByText(/Parcela: Novembro a dezembro de 2026/).first()).toBeVisible();
  await expect(page.getByText(/Parcela: Outubro de 2026/).first()).toBeVisible();

  // Todos os 13 indicadores com contagem >= 1 no recorte
  const expectedAlerts = [
    "Mesma nota em mais de uma parcela",
    "Mesmo PDF anexado em mais de um lançamento",
    "Mesmo comprovante bancário reutilizado",
    "Mesma nota ou PDF em outra entidade",
    "PDF incompleto ou ilegível",
    "Possível pagamento em dobro",
    "Emissão fora do período da parcela",
    "Sequência numérica atípica do credor",
    "Documento não fiscal",
    "Pendência de prestação ou retirada",
    "Despesas acima do repasse ou termo",
    "Credores com nomes muito parecidos",
    "Identificação genérica do documento",
  ];
  for (const label of expectedAlerts) {
    await expect(page.getByText(label).first()).toBeVisible();
  }

  // Exportação PDF e CSV
  const pdfHref = await page.getByRole("link", { name: "Baixar PDF" }).getAttribute("href");
  const csvHref = await page.getByRole("link", { name: "Exportar CSV" }).getAttribute("href");
  expect(pdfHref).toBeTruthy();
  expect(csvHref).toBeTruthy();

  const pdfRes = await page.request.get(pdfHref!);
  expect(pdfRes.status()).toBe(200);
  const exportedPdf = await PDFDocument.load(await pdfRes.body());
  expect(exportedPdf.getPageCount()).toBeGreaterThanOrEqual(1);

  const csvRes = await page.request.get(csvHref!);
  expect(csvRes.status()).toBe(200);
  const csvText = await csvRes.text();
  expect(csvText).toContain("Fornecedor Central");
  expect(csvText).toContain("Novembro a dezembro de 2026");
  expect(csvText).toContain("Mesma nota em mais de uma parcela");

  // Acesso ao PDF da nota e do comprovante pelo admin
  expect((await page.request.get(`/admin/conferencia/arquivo/${idDup1}?tipo=nota`)).status()).toBe(200);
  expect((await page.request.get(`/admin/conferencia/arquivo/${idDup1}?tipo=comprovante`)).status()).toBe(200);

  db.close();
});
