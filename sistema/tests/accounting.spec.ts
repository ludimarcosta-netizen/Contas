import { expect, test } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { hashPassword } from "../lib/password.mjs";

test("fecha competência após comprovante privado e envia o ofício ao Tramita", async ({ page, browser }) => {
  test.setTimeout(55_000);
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const account = randomUUID();
  const calls: { path: string; signature: string; expected: string; account?: string }[] = [];
  let receivedFiles: string[] = [];
  let prompt = "";
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString();
    const data = JSON.parse(body);
    const expected = createHmac("sha256", "contas-test".repeat(4))
      .update(`${req.headers["x-integracao-timestamp"]}.${req.headers["x-integracao-id"]}.POST.${req.url}.${body}`).digest("hex");
    calls.push({ path: req.url!, signature: String(req.headers["x-integracao-assinatura"]), expected, account: data.account });
    res.setHeader("Content-Type", "application/json");
    if (req.url?.endsWith("/conta")) return res.end(JSON.stringify({ account, name: "Entidade Teste Competência" }));
    if (req.url === "/api/chat") {
      prompt = data.messages[0].content;
      return res.end(JSON.stringify({ message: { content: "Encaminhamos a prestação de contas, acompanhada dos documentos anexos." } }));
    }
    const files = unzipSync(Buffer.from(data.archive, "base64"));
    receivedFiles = Object.keys(files);
    await PDFDocument.load(files["oficio-e-relacao-de-despesas.pdf"]);
    return res.end(JSON.stringify({ protocol: "00042/2026" }));
  });
  await new Promise<void>(resolve => server.listen(3107, "127.0.0.1", resolve));
  try {
    const entity = db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Teste Competência").lastInsertRowid;
    const password = hashPassword("Teste-contas-123");
    db.prepare("INSERT INTO users(entity_id,email,password,name) VALUES (?,?,?,?)")
      .run(entity, "competencia@example.test", password, "Pessoa Responsável");
    db.prepare("INSERT INTO administrators(email,password) VALUES (?,?)").run("competencia-admin@example.test", password);
    const creditor = db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entity, "Fornecedor da Competência").lastInsertRowid;
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const bytes = Buffer.from(await pdf.save());
    const expense = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf,status)
      VALUES (?,?,2026,1,'123','2026-01-04',7000,'Despesa da competência',?,'published')`).run(entity, creditor, bytes).lastInsertRowid;

    async function login(target: typeof page, email: string) {
      await target.goto("/entrar");
      await target.getByLabel("E-mail").fill(email);
      await target.getByLabel("Senha").fill("Teste-contas-123");
      await target.getByRole("button", { name: "Entrar" }).click();
    }
    await login(page, "competencia-admin@example.test");
    await page.locator("summary").filter({ hasText: "Entidade Teste Competência" }).click();
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    await page.getByRole("textbox", { name: "Conta de pessoa jurídica no Tramita" }).fill("11.222.333/0001-81");
    await page.getByRole("button", { name: "Vincular pelo CNPJ" }).click();
    await expect(page.getByText("Conta do Tramita vinculada.")).toBeVisible();

    const owner = await browser.newPage();
    await login(owner, "competencia@example.test");
    await owner.getByRole("link", { name: "Prestações de contas" }).click();
    await owner.getByLabel("Ano", { exact: true }).fill("2026");
    await owner.getByRole("button", { name: "Abrir exercício" }).click();
    await owner.getByLabel("Objeto do convênio").fill("Projeto da entidade");
    await owner.getByRole("button", { name: "Iniciar prestação", exact: true }).click();
    await owner.getByRole("checkbox", { name: /Conferi os documentos/ }).check();
    await owner.getByRole("button", { name: "Encerrar e protocolar" }).click();
    await expect(owner.getByRole("status")).toContainText("anexe o comprovante bancário");

    await owner.getByLabel("Comprovante bancário (PDF)").setInputFiles({ name: "banco.pdf", mimeType: "application/pdf", buffer: bytes });
    await owner.getByRole("button", { name: "Enviar comprovante" }).click();
    await expect(owner.getByRole("status")).toContainText("Comprovante salvo");
    const url = (await owner.getByRole("link", { name: "Baixar comprovante" }).getAttribute("href"))!;
    expect((await owner.request.get(url)).status()).toBe(200);
    const guest = await browser.newPage();
    await guest.goto(`/?entidade=${entity}`);
    expect((await guest.request.get(url)).status()).toBe(404);
    expect((await page.request.get(url)).status()).toBe(404);
    expect(await guest.getByRole("link", { name: "Baixar comprovante" }).count()).toBe(0);

    await owner.getByRole("checkbox", { name: /Conferi os documentos/ }).check();
    await owner.getByRole("button", { name: "Encerrar e protocolar" }).click();
    await expect(owner.getByRole("status")).toContainText("Prestação encerrada");
    expect(() => db.prepare("UPDATE expenses SET cents = 1 WHERE id = ?").run(expense)).toThrow("ACCOUNTING_CLOSED");
    await expect.poll(async () => {
      await owner.reload();
      return await owner.getByText("Protocolo 00042/2026").count();
    }, { timeout: 22_000 }).toBe(1);
    expect(prompt).toContain("documentos seguem anexos");
    expect(prompt).not.toMatch(/Janeiro|2026/);
    expect(receivedFiles).toContain(`despesas/${expense}-comprovante-bancario.pdf`);
    expect(calls.filter(call => call.path.includes("/integracao/")).every(call => call.signature === `sha256=${call.expected}`)).toBe(true);
    expect(calls.find(call => call.path.endsWith("/prestacoes"))?.account).toBe(account);
    await owner.getByRole("button", { name: "Encerrar exercício" }).click();
    await expect(owner.getByRole("status")).toContainText("Exercício encerrado");
    await owner.close();
    await guest.close();
  } finally {
    db.close();
    server.close();
  }
});
