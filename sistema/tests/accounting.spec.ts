import { expect, test } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { unzipSync } from "fflate";
import { PDFDocument } from "pdf-lib";
import { hashPassword } from "../lib/password.mjs";

test("fecha novembro e dezembro juntos sem reenviar a competência histórica", async ({ page, browser }) => {
  test.setTimeout(55_000);
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const account = randomUUID();
  const calls: { path: string; signature: string; expected: string; account?: string; period?: string }[] = [];
  let receivedFiles: string[] = [];
  let prompt = "";
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const body = Buffer.concat(chunks).toString();
    const data = JSON.parse(body);
    const expected = createHmac("sha256", "contas-test".repeat(4))
      .update(`${req.headers["x-integracao-timestamp"]}.${req.headers["x-integracao-id"]}.POST.${req.url}.${body}`).digest("hex");
    calls.push({ path: req.url!, signature: String(req.headers["x-integracao-assinatura"]), expected, account: data.account, period: data.period });
    res.setHeader("Content-Type", "application/json");
    if (req.url?.endsWith("/conta")) return res.end(JSON.stringify({ account, name: "Entidade Teste Competência", cnpj: "11222333000181", endereco: "Rua da Entidade", numero: "21", cidade: "Chapadão do Céu", uf: "GO", email: "contato@example.test", telefone: "(64) 3000-1234" }));
    if (req.url === "/api/chat") {
      prompt = data.messages[0].content;
      return res.end(JSON.stringify({ message: { content: "Encaminhamos a prestação de contas, acompanhada dos documentos anexos." } }));
    }
    const files = unzipSync(Buffer.from(data.archive, "base64"));
    receivedFiles = Object.keys(files);
    expect((await PDFDocument.load(files["oficio-e-relacao-de-despesas.pdf"])).getPageCount()).toBeGreaterThanOrEqual(2);
    const original = Object.entries(files).find(([name]) => name.endsWith("-interno-revisado.txt"));
    expect(Buffer.from(original?.[1] ?? []).toString()).toBe("anexo revisado");
    return res.end(JSON.stringify({ protocol: "00042/2026" }));
  });
  await new Promise<void>(resolve => server.listen(3107, "127.0.0.1", resolve));
  try {
    const entity = db.prepare("INSERT INTO entities(name) VALUES (?)").run("Entidade Teste Competência").lastInsertRowid;
    const password = hashPassword("Teste-contas-123");
    const actor = db.prepare("INSERT INTO users(entity_id,email,password,name) VALUES (?,?,?,?)")
      .run(entity, "competencia@example.test", password, "Pessoa Responsável").lastInsertRowid;
    db.prepare("INSERT INTO administrators(email,password) VALUES (?,?)").run("competencia-admin@example.test", password);
    const creditor = db.prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?)").run(entity, "Fornecedor da Competência").lastInsertRowid;
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const bytes = Buffer.from(await pdf.save());
    const expense = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf,status)
      VALUES (?,?,2026,11,'123','2026-11-04',7000,'Despesa da competência',?,'draft')`).run(entity, creditor, bytes).lastInsertRowid;

    db.prepare("INSERT INTO accounting_years(entity_id,year,opened_by) VALUES (?,2026,?)").run(entity, actor);
    const historical = db.prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf,status)
      VALUES (?,?,2026,10,'999','2026-10-20',9000,'Despesa já entregue',?,'published')`).run(entity, creditor, bytes).lastInsertRowid;
    db.prepare(`INSERT INTO accounting_reports(entity_id,year,month,object,agreement,event_id,opened_by,closed_at,delivered_externally)
      VALUES (?,2026,10,'Projeto anterior','12/2026',?,?,CURRENT_TIMESTAMP,1)`).run(entity, randomUUID(), actor);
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
    db.prepare("UPDATE users SET position = ? WHERE id = ?").run("Presidente", actor);

    const owner = await browser.newPage();
    await login(owner, "competencia@example.test");
    const viewport = owner.viewportSize()!;
    await owner.setViewportSize({ width: 390, height: 844 });
    const menu = owner.getByRole("navigation", { name: "Ações da entidade" });
    const edit = menu.getByRole("button", { name: "Editar entidade" });
    await expect(edit).toHaveCSS("border-radius", "8px");
    await expect(menu.getByRole("link", { name: "Prestações de contas" })).toHaveCSS("border-radius", "8px");
    await edit.click();
    const entityEditor = owner.getByRole("dialog", { name: "Editar entidade" });
    await expect(entityEditor).toBeVisible();
    await expect(owner.getByLabel("Dados adicionais do cabeçalho")).toHaveValue(/CNPJ 11\.222\.333\/0001-81\nRua da Entidade, 21/);
    await expect(owner.getByLabel("Dados do rodapé")).toHaveValue("contato@example.test · (64) 3000-1234");
    await owner.getByLabel("Dados adicionais do cabeçalho").fill("Secretaria da associação");
    await owner.getByLabel("Dados do rodapé").fill("Correspondência institucional");
    await owner.getByRole("button", { name: "Salvar cabeçalho e rodapé" }).click();
    await expect(owner.getByRole("status")).toContainText("Cabeçalho e rodapé salvos.");
    await entityEditor.getByRole("button", { name: "Fechar" }).click();
    await expect(edit).toBeFocused();
    await owner.setViewportSize(viewport);
    await owner.getByRole("link", { name: "Prestações de contas" }).click();
    const history = owner.locator("details").filter({ has: owner.getByText("Outubro de 2026 · Fechada e entregue à Prefeitura", { exact: true }) });
    await history.locator("summary").click();
    expect(await history.getByRole("button", { name: "Encerrar e protocolar" }).count()).toBe(0);
    expect(await history.getByLabel("Comprovante bancário (PDF)").count()).toBe(0);
    await expect(owner.getByLabel("Competência inicial")).toHaveValue("2026-11");
    await expect(owner.getByLabel("Objeto do convênio")).toHaveValue("Projeto anterior");
    await expect(owner.getByLabel("Número do termo de convênio")).toHaveValue("12/2026");
    await owner.getByLabel("Objeto do convênio").fill("Projeto atualizado");
    await owner.getByLabel("Número do termo de convênio").fill("13/2026");
    await owner.getByRole("button", { name: "Iniciar prestação", exact: true }).click();
    await expect(owner.getByText("Prestação aberta.", { exact: true })).toBeVisible();
    expect(db.prepare("SELECT object,agreement FROM accounting_reports WHERE entity_id=? AND year=2026 AND month=11")
      .get(entity)).toEqual({ object: "Projeto atualizado", agreement: "13/2026" });
    await owner.getByLabel("Ano", { exact: true }).fill("2027");
    await owner.getByRole("button", { name: "Abrir exercício" }).click();
    await expect(owner.getByText("2027 · Aberto")).toBeVisible();

    await owner.getByRole("link", { name: "Voltar aos lançamentos" }).click();
    await owner.getByRole("combobox", { name: "Credor", exact: true }).fill("Fornecedor da Competência");
    await owner.getByLabel("Número da nota").fill("124");
    await owner.getByLabel("Data de emissão").fill("2026-12-04");
    await expect(owner.getByLabel("Mês de referência")).toHaveValue("Dezembro");
    await owner.getByLabel("Valor custeado com recursos públicos").fill("80");
    await owner.getByLabel("Descrição da despesa").fill("Despesa de dezembro");
    await owner.getByLabel("Nota fiscal (PDF, até 5 MB)").setInputFiles({ name: "nf.pdf", mimeType: "application/pdf", buffer: bytes });
    await owner.getByLabel("Anexos opcionais").setInputFiles([
      { name: "interno.txt", mimeType: "text/plain", buffer: Buffer.from("uso interno") },
      { name: "observacoes.txt", mimeType: "text/plain", buffer: Buffer.from("observações") },
    ]);
    await owner.getByRole("button", { name: "Salvar e publicar" }).click();
    await expect(owner.getByText("Lançamento publicado.")).toBeVisible();
    const december = db.prepare("SELECT id,month,status FROM expenses WHERE entity_id=? AND invoice='124'").get(entity) as { id: number; month: number; status: string };
    expect(december.status).toBe("published");
    expect(december.month).toBe(12);
    expect(db.prepare("SELECT 1 FROM accounting_receipts WHERE expense_id=?").get(december.id)).toBeUndefined();

    await owner.reload();
    const launch = owner.locator(`#lancamento-${december.id}`);
    await launch.locator(":scope > summary").click();
    await launch.getByLabel("Recibo ou comprovante bancário").setInputFiles({ name: "recibo.pdf", mimeType: "application/pdf", buffer: bytes });
    await launch.getByRole("button", { name: "Salvar recibo" }).click();
    await expect(launch.getByRole("link", { name: "Baixar recibo ou comprovante bancário" })).toBeVisible();
    await launch.getByLabel("Adicionar anexos").setInputFiles({ name: "interno-depois.txt", mimeType: "text/plain", buffer: Buffer.from("anexo posterior") });
    await launch.getByRole("button", { name: "Salvar anexos" }).click();
    await expect(launch.getByRole("link", { name: "observacoes.txt" })).toBeVisible();
    const localAttachment = launch.getByRole("link", { name: "interno-depois.txt" });
    await expect(localAttachment).toBeVisible();
    const privateUrl = (await localAttachment.getAttribute("href"))!;
    expect(await (await owner.request.get(privateUrl)).text()).toBe("anexo posterior");
    const attachment = launch.locator("li").filter({ has: owner.getByRole("link", { name: "interno-depois.txt" }) });
    await attachment.getByText("Substituir anexo").click();
    await attachment.getByLabel("Novo arquivo").setInputFiles({ name: "interno-revisado.txt", mimeType: "text/plain", buffer: Buffer.from("anexo revisado") });
    await attachment.getByRole("button", { name: "Salvar novo anexo" }).click();
    await expect(launch.getByRole("link", { name: "interno-revisado.txt" })).toBeVisible();
    expect(await (await owner.request.get(privateUrl)).text()).toBe("anexo revisado");
    await owner.getByRole("link", { name: "Prestações de contas" }).click();
    await expect(owner.getByText("Novembro a dezembro de 2026 · Aberta", { exact: true })).toBeVisible();
    await owner.getByRole("button", { name: "Revisar ofício" }).click();
    await owner.getByRole("checkbox", { name: /Conferi o ofício/ }).check();
    await owner.getByRole("button", { name: "Encerrar e protocolar" }).click();
    await expect(owner.getByRole("status")).toContainText("Há rascunhos para publicar");

    for (const invoice of ["123"]) {
      const row = owner.locator(".accounting-expenses li").filter({ hasText: `Documento ${invoice}` });
      await row.getByLabel("Comprovante bancário (PDF)").setInputFiles({ name: "banco.pdf", mimeType: "application/pdf", buffer: bytes });
      await row.getByRole("button", { name: "Enviar comprovante" }).click();
      await expect(row.getByRole("link", { name: "Baixar comprovante" })).toBeVisible();
    }
    const url = (await owner.getByRole("link", { name: "Baixar comprovante" }).first().getAttribute("href"))!;
    expect((await owner.request.get(url)).status()).toBe(200);    const guest = await browser.newPage();
    await guest.goto(`/?entidade=${entity}`);
    expect((await guest.request.get(url)).status()).toBe(404);
    expect((await guest.request.get(privateUrl)).status()).toBe(404);
    expect((await page.request.get(privateUrl)).status()).toBe(404);
    expect(await guest.getByText("interno.txt", { exact: true }).count()).toBe(0);
    expect((await page.request.get(url)).status()).toBe(404);
    expect(await guest.getByRole("link", { name: "Baixar comprovante" }).count()).toBe(0);

    await owner.getByRole("button", { name: "Revisar ofício" }).click();
    await owner.getByRole("checkbox", { name: /Conferi o ofício/ }).check();
    await owner.getByRole("button", { name: "Encerrar e protocolar" }).click();
    await expect(owner.getByRole("status")).toContainText("Os comprovantes já estão anexados");
    await owner.getByRole("link", { name: "Revisar e publicar lançamento" }).click();
    const legacy = owner.locator(`#lancamento-${expense}`);
    await expect(legacy.getByRole("button", { name: "Publicar despesa" })).toBeVisible();
    await legacy.getByLabel(/Revisei os dados/).check();
    await legacy.getByRole("button", { name: "Publicar despesa" }).click();
    await expect(owner.getByRole("status")).toContainText("Despesa publicada.");
    await owner.getByRole("link", { name: "Prestações de contas" }).click();
    await expect(owner.getByText("Publicação em dia · Todos os comprovantes anexados")).toBeVisible();
    await owner.getByRole("button", { name: "Revisar ofício" }).click();
    const preview = owner.getByRole("article", { name: "Prévia do ofício" });
    await expect(preview).toContainText("Encaminhamos a prestação");
    await expect(preview).toContainText("Presidente");
    await expect(preview).toContainText("11.222.333/0001-81");
    await expect(preview).toContainText("Secretaria da associação");
    await expect(preview).toContainText("Correspondência institucional");
    await owner.getByRole("button", { name: "Editar ofício" }).click();
    await owner.getByLabel("Assunto", { exact: true }).fill("Assunto: Prestação do último bimestre");
    await owner.getByLabel("Despedida").fill("Cordialmente,");
    const revised = "Encaminho para análise.\nA relação e os comprovantes seguem anexos.";
    await owner.getByLabel("Redação do ofício").fill(revised);
    await owner.getByRole("button", { name: "Concluir edição" }).click();
    await expect(preview).toContainText("A relação e os comprovantes seguem anexos.");
    await owner.getByRole("checkbox", { name: /Conferi o ofício/ }).check();
    await owner.getByRole("button", { name: "Encerrar e protocolar" }).click();
    await expect(owner.getByRole("status")).toContainText("Prestação encerrada");
    expect(() => db.prepare("UPDATE expenses SET cents = 1 WHERE id = ?").run(expense)).toThrow("ACCOUNTING_CLOSED");
    await expect.poll(async () => {
      await owner.reload();
      return await owner.getByText("Protocolo 00042/2026").count();
    }, { timeout: 22_000 }).toBe(1);
    const snapshot = db.prepare("SELECT payload FROM accounting_reports WHERE entity_id = ? AND month = 11").get(entity) as { payload: string };
    const data = JSON.parse(snapshot.payload);
    expect(data).toMatchObject({
      content: { subject: "Assunto: Prestação do último bimestre", closing: "Cordialmente," },
      stationery: { header: "Secretaria da associação", footer: "Correspondência institucional" },
      position: "Presidente", accumulated: 24000,
    });
    expect(data.content.introduction.replaceAll("\r\n", "\n")).toBe(revised);
    expect(prompt).toContain("documentos seguem anexos");
    expect(prompt).not.toMatch(/Janeiro|2026/);
    expect(receivedFiles).toContain(`despesas/${expense}-comprovante-bancario.pdf`);
    expect(receivedFiles).toContain(`despesas/${december.id}-comprovante-bancario.pdf`);
    expect(receivedFiles).not.toContain(`despesas/${historical}-documento.pdf`);
    expect(receivedFiles.filter(name => name.includes("/anexos/"))).toHaveLength(3);
    expect(calls.find(call => call.path.endsWith("/prestacoes"))?.period).toBe("Novembro a dezembro de 2026");
    expect(calls.filter(call => call.path.includes("/integracao/")).every(call => call.signature === `sha256=${call.expected}`)).toBe(true);
    expect(calls.find(call => call.path.endsWith("/prestacoes"))?.account).toBe(account);
    await owner.getByRole("listitem").filter({ hasText: "2026 · Aberto" }).getByRole("button", { name: "Encerrar exercício" }).click();
    await expect(owner.getByRole("status")).toContainText("Exercício encerrado");
    await owner.close();
    await guest.close();
  } finally {
    db.close();
    server.close();
  }
});
