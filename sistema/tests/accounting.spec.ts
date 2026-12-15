import { expect, test } from "@playwright/test";
import { createHmac, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { DatabaseSync } from "node:sqlite";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFString } from "pdf-lib";
import { hashPassword } from "../lib/password.mjs";

test("fecha novembro e dezembro juntos sem reenviar a competência histórica", async ({ page, browser }) => {
  test.setTimeout(75_000);
  const db = new DatabaseSync(process.env.DATA_FILE!);
  const account = randomUUID();
  const signatureId = randomUUID();
  const signerId = randomUUID();
  const verification = "1234-ABCD-5678-EF00";
  let signedLetter: Buffer;
  let signed = false;
  const calls: { path: string; signature: string; expected: string; account?: string; period?: string }[] = [];
  const receivedFiles = new Map<string, Buffer>();
  let receivedConferenceNote: { summary?: string; pdf?: string } | undefined;
  let submitted: Buffer = Buffer.alloc(0);
  let releasePreparation = () => {};
  const preparation = new Promise<void>(resolve => { releasePreparation = resolve; });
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
    if (req.url?.endsWith("/assinatura/elegibilidade")) {
      expect(data.cpf ?? data.id).toBe(data.cpf ? "52998224725" : signerId);
      return res.end(JSON.stringify({ signer: signerId }));
    }
    if (req.url?.endsWith("/assinatura")) {
      expect(data.signer).toBe(signerId);
      await preparation;
      const pdf = await PDFDocument.load(Buffer.from(data.letter, "base64"));
      expect(pdf.getPageCount()).toBe(1);
      pdf.addPage([600, 800]);
      signedLetter = Buffer.from(await pdf.save());
      return res.end(JSON.stringify({ signature: signatureId }));
    }
    if (req.url?.endsWith("/assinatura/estado")) {
      expect(data.signature).toBe(signatureId);
      return res.end(JSON.stringify(signed ? { status: "ASSINADO", letter: signedLetter.toString("base64"), verification } : { status: "PENDENTE" }));
    }
    if (req.url?.endsWith("/assinatura/operacao")) {
      expect(data.signature).toBe(signatureId);
      expect(data.signer).toBe(signerId);
      expect(data.method).toBe("simple");
      if (data.password !== "Senha-ficticia-Tramita") {
        res.statusCode = 401;
        return res.end("{}");
      }
      signed = true;
      return res.end(JSON.stringify({ signed: true }));
    }
    if (req.url === "/api/chat") {
      prompt = data.messages[0].content;
      return res.end(JSON.stringify({ message: { content: "Encaminhamos a prestação de contas, acompanhada dos documentos anexos." } }));
    }
    expect(data.archive).toBeUndefined();
    expect(data.signature).toBe(signatureId);
    receivedConferenceNote = data.conferenceNote;
    submitted = Buffer.from(data.pdf, "base64");
    const document = await PDFDocument.load(submitted);
    expect(document.getPageCount()).toBe(10);
    expect(document.getPage(1).getWidth()).toBe(600);
    expect(document.getPage(3).getWidth()).toBe(620);
    const names = document.catalog.lookup(PDFName.of("Names"), PDFDict)
      .lookup(PDFName.of("EmbeddedFiles"), PDFDict).lookup(PDFName.of("Names"), PDFArray);
    for (let index = 0; index < names.size(); index += 2) {
      const filename = names.lookup(index);
      if (!(filename instanceof PDFHexString || filename instanceof PDFString)) throw new Error("Nome de anexo inválido");
      const name = filename.decodeText();
      const spec = names.lookup(index + 1, PDFDict).lookup(PDFName.of("EF"), PDFDict);
      const stream = document.context.lookup(spec.get(PDFName.of("F")));
      expect(stream).toBeInstanceOf(PDFRawStream);
      receivedFiles.set(name, Buffer.from(decodePDFRawStream(stream as PDFRawStream).decode()));
    }
    expect(receivedFiles.get("oficio.pdf")).toEqual(signedLetter);
    const original = [...receivedFiles].find(([name]) => name.endsWith("-interno-revisado.txt"));
    expect(original?.[1].toString()).toBe("anexo revisado");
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
      await target.getByLabel("Senha", { exact: true }).fill("Teste-contas-123");
      await target.getByRole("button", { name: "Entrar" }).click();
    }
    await login(page, "competencia-admin@example.test");
    await page.locator("summary").filter({ hasText: "Entidade Teste Competência" }).click();
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    await page.getByRole("textbox", { name: "Conta de pessoa jurídica no Tramita" }).fill("11.222.333/0001-81");
    await page.getByRole("button", { name: "Vincular pelo CNPJ" }).click();
    await expect(page.getByText("Conta do Tramita vinculada.")).toBeVisible();
    await page.reload();
    await page.locator("summary").filter({ hasText: "Entidade Teste Competência" }).click();
    await page.getByRole("button", { name: "Editar", exact: true }).click();
    await page.getByLabel("Cargo na entidade", { exact: true }).last().fill("Presidente");
    await page.getByLabel("CPF para vínculo de assinatura no Tramita").last().fill("529.982.247-25");
    await page.getByRole("button", { name: "Salvar responsável" }).click();
    await expect(page.getByText("Dados do responsável atualizados.")).toBeVisible();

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
    expect(await history.getByRole("button", { name: "Preparar para assinar" }).count()).toBe(0);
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
    await expect(launch.getByRole("link", { name: "Visualizar recibo ou comprovante bancário (PDF)" })).toBeVisible();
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
    const decemberRow = owner.locator(".accounting-expenses li").filter({ hasText: "Documento 124" });
    await decemberRow.getByRole("link", { name: "Visualizar nota fiscal (PDF)" }).click();
    await expect(owner.getByRole("dialog", { name: "Visualizar nota fiscal (PDF)" }).locator("iframe"))
      .toHaveAttribute("src", `/notas/${december.id}?visualizar=1`);
    await owner.getByRole("button", { name: "Fechar", exact: true }).click();
    await decemberRow.getByRole("link", { name: "Visualizar comprovante bancário (PDF)" }).click();
    const receiptDialog = owner.getByRole("dialog", { name: "Visualizar comprovante bancário (PDF)" });
    const receiptPreview = `/painel/prestacoes/arquivos/${december.id}?tipo=comprovante&visualizar=1`;
    await expect(receiptDialog.locator("iframe")).toHaveAttribute("src", receiptPreview);
    expect((await owner.request.get(receiptPreview)).headers()["content-disposition"]).toMatch(/^inline/);
    await receiptDialog.getByRole("button", { name: "Fechar" }).click();
    const replacement = await PDFDocument.create();
    replacement.addPage();
    replacement.addPage();
    const replacementBytes = Buffer.from(await replacement.save());
    await decemberRow.getByText("Substituir nota fiscal do lançamento").click();
    await decemberRow.getByLabel("Novo documento").setInputFiles({ name: "nota-revisada.pdf", mimeType: "application/pdf", buffer: replacementBytes });
    await decemberRow.getByRole("button", { name: "Salvar novo documento" }).click();
    await expect(owner.getByRole("status")).toContainText("Documento substituído.");
    await expect(owner.getByRole("button", { name: "Revisar ofício" })).toBeDisabled();
    await expect(owner.getByText("Anexe o extrato bancário completo do período para revisar o ofício.")).toBeVisible();
    await expect(owner.getByRole("article", { name: "Prévia do ofício" })).toHaveCount(0);
    expect(prompt).toBe("");
    const statement = await PDFDocument.create();
    statement.addPage([620, 800]);
    const statementBytes = Buffer.from(await statement.save());
    await owner.getByLabel(/Extrato bancário completo do período/).setInputFiles({ name: "extrato.pdf", mimeType: "application/pdf", buffer: statementBytes });
    await owner.getByRole("button", { name: "Enviar extrato" }).click();
    await expect(owner.getByRole("status")).toContainText("Extrato bancário salvo");
    await owner.getByRole("button", { name: "Revisar ofício" }).click();
    await owner.getByRole("checkbox", { name: /Conferi o ofício/ }).check();
    await owner.getByRole("button", { name: "Preparar para assinar" }).click();
    await expect(owner.getByRole("status")).toContainText("Há rascunhos para publicar");

    for (const invoice of ["123"]) {
      const row = owner.locator(".accounting-expenses li").filter({ hasText: `Documento ${invoice}` });
      await row.getByLabel("Comprovante bancário (PDF)").setInputFiles({ name: "banco.pdf", mimeType: "application/pdf", buffer: bytes });
      await row.getByRole("button", { name: "Enviar comprovante" }).click();
      await expect(row.getByRole("link", { name: "Visualizar comprovante bancário (PDF)" })).toBeVisible();
    }
    const url = (await owner.getByRole("link", { name: "Visualizar comprovante bancário (PDF)" }).first().getAttribute("href"))!;
    expect((await owner.request.get(url)).status()).toBe(200);    const guest = await browser.newPage();
    await guest.goto(`/?entidade=${entity}`);
    expect((await guest.request.get(url)).status()).toBe(404);
    expect((await guest.request.get(receiptPreview)).status()).toBe(404);
    expect(await (await guest.request.get(`/notas/${december.id}`)).body()).toEqual(replacementBytes);
    expect((await guest.request.get(privateUrl)).status()).toBe(404);
    expect((await page.request.get(privateUrl)).status()).toBe(404);
    expect(await guest.getByText("interno.txt", { exact: true }).count()).toBe(0);
    expect((await page.request.get(url)).status()).toBe(404);
    expect(await guest.getByRole("link", { name: "Visualizar comprovante bancário (PDF)" }).count()).toBe(0);

    await owner.getByRole("button", { name: "Revisar ofício" }).click();
    await owner.getByRole("checkbox", { name: /Conferi o ofício/ }).check();
    await owner.getByRole("button", { name: "Preparar para assinar" }).click();
    await expect(owner.getByRole("status")).toContainText("Os comprovantes já estão anexados");
    await owner.getByRole("link", { name: "Revisar e publicar lançamento" }).click();
    const legacy = owner.locator(`#lancamento-${expense}`);
    await expect(legacy.getByRole("button", { name: "Publicar despesa" })).toBeVisible();
    await legacy.getByLabel(/Revisei os dados/).check();
    await legacy.getByRole("button", { name: "Publicar despesa" }).click();
    await expect(owner.getByRole("status")).toContainText("Despesa publicada.");
    await owner.getByRole("link", { name: "Prestações de contas" }).click();
    await expect(owner.getByText("Publicação em dia · Todos os comprovantes anexados")).toBeVisible();
    const statementUrl = (await owner.getByRole("link", { name: "Visualizar extrato bancário (PDF)" }).getAttribute("href"))!;
    expect((await guest.request.get(statementUrl)).status()).toBe(404);
    await owner.getByRole("button", { name: "Revisar ofício" }).click();
    const preview = owner.getByRole("article", { name: "Prévia do ofício" });
    await expect(preview).toContainText("Encaminhamos a prestação");
    await expect(preview.getByText(/Encaminhamos a prestação/)).toHaveCSS("text-align", "justify");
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
    await owner.getByRole("button", { name: "Preparar para assinar" }).click();
    await expect(owner.getByRole("status").filter({ hasText: "Preparando ofício para assinatura" })).toBeVisible();
    await expect(owner.getByRole("button", { name: "Assinar com senha" })).toHaveCount(0);
    expect(() => db.prepare("UPDATE expenses SET cents = 1 WHERE id = ?").run(expense)).toThrow("ACCOUNTING_CLOSED");
    releasePreparation();
    await expect(owner.getByRole("button", { name: "Assinar com senha" })).toBeVisible({ timeout: 20000 });
    await expect(owner.getByText("Preparando ofício para assinatura…")).toHaveCount(0);
    await expect(owner.getByRole("button", { name: "Assinar com certificado digital" })).toBeVisible();
    const conference = (await owner.getByRole("link", { name: "Conferir prestação completa (PDF)" }).getAttribute("href"))!;
    const complete = await owner.request.get(conference);
    expect(complete.status()).toBe(200);
    expect((await PDFDocument.load(await complete.body())).getPageCount()).toBe(9);
    expect((await guest.request.get(conference)).status()).toBe(404);
    expect(calls.some(call => call.path.endsWith("/prestacoes"))).toBe(false);
    await owner.getByLabel("Senha da conta pessoal no Tramita").fill("incorreta");
    await owner.getByRole("button", { name: "Assinar com senha" }).click();
    await expect(owner.getByRole("region", { name: "Assinatura do ofício" }).getByRole("alert")).toContainText("Confira a senha");
    await owner.getByLabel("Senha da conta pessoal no Tramita").fill("Senha-ficticia-Tramita");
    await owner.getByRole("button", { name: "Assinar com senha" }).click();
    await expect(owner).toHaveURL(/\/painel\/prestacoes/);
    await expect.poll(async () => {
      await owner.reload();
      return await owner.getByText("Protocolo 00042/2026").count();
    }, { timeout: 22_000 }).toBe(1);
    await owner.getByText("Novembro a dezembro de 2026 · Protocolo 00042/2026", { exact: true }).click();
    await expect(owner.getByRole("link", { name: "Verificar assinatura no Tramita" }))
      .toHaveAttribute("href", `http://127.0.0.1:3200/verificacao/${verification}`);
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
    expect(receivedFiles.get("extrato-bancario.pdf")).toEqual(statementBytes);
    expect(receivedFiles.get(`despesas - ${expense}-comprovante-bancario.pdf`)).toEqual(bytes);
    expect(receivedFiles.get(`despesas - ${december.id}-comprovante-bancario.pdf`)).toEqual(bytes);
    expect(receivedFiles.has(`despesas - ${historical}-documento.pdf`)).toBe(false);
    expect([...receivedFiles.keys()].filter(name => name.includes(" - anexos - "))).toHaveLength(3);
    const finalUrl = (await owner.getByRole("link", { name: "Baixar prestação em PDF único" }).getAttribute("href"))!;
    expect(await (await owner.request.get(finalUrl)).body()).toEqual(submitted);
    expect(calls.find(call => call.path.endsWith("/prestacoes"))?.period).toBe("Novembro a dezembro de 2026");
    expect(calls.filter(call => call.path.includes("/integracao/")).every(call => call.signature === `sha256=${call.expected}`)).toBe(true);
    expect(calls.find(call => call.path.endsWith("/prestacoes"))?.account).toBe(account);
    expect(receivedConferenceNote?.summary).toContain("ÍNDICE DE CONFERÊNCIA");
    expect(receivedConferenceNote?.pdf).toBeTruthy();
    const noteDoc = await PDFDocument.load(Buffer.from(receivedConferenceNote!.pdf!, "base64"));
    expect(noteDoc.getPageCount()).toBeGreaterThanOrEqual(1);
    await owner.getByRole("listitem").filter({ hasText: "2026 · Aberto" }).getByRole("button", { name: "Encerrar exercício" }).click();
    await expect(owner.getByRole("status")).toContainText("Exercício encerrado");
    await owner.close();
    await guest.close();
  } finally {
    releasePreparation();
    db.close();
    server.close();
  }
});
