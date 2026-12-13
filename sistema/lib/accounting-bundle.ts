import { PageSizes, PDFDocument, StandardFonts } from "pdf-lib";

export const bankStatementLimit = 20 * 1024 * 1024;
export const accountingSourceLimit = 30 * 1024 * 1024;
export const accountingBundleLimit = 64 * 1024 * 1024;

export async function assembleAccountingPdf(files: Record<string, Uint8Array>, embedOriginals: boolean) {
  const result = await PDFDocument.create();
  result.setTitle("Prestação de contas");
  const embeddedOnly: string[] = [];
  for (const [path, bytes] of Object.entries(files)) {
    const name = path.replaceAll("/", " - ");
    let visible = false;
    if (path.toLowerCase().endsWith(".pdf")) {
      try {
        const source = await PDFDocument.load(bytes);
        const pages = await result.copyPages(source, source.getPageIndices());
        for (const page of pages) result.addPage(page);
        visible = pages.length > 0;
      } catch (error) {
        if (path === "oficio.pdf" || path === "relacao-de-despesas.pdf" || path === "extrato-bancario.pdf")
          throw error;
      }
    } else if (/\.(png|jpe?g)$/i.test(path)) {
      try {
        const image = /\.png$/i.test(path) ? await result.embedPng(bytes) : await result.embedJpg(bytes);
        const page = result.addPage(PageSizes.A4);
        const size = image.scaleToFit(page.getWidth() - 48, page.getHeight() - 48);
        page.drawImage(image, { ...size, x: (page.getWidth() - size.width) / 2, y: (page.getHeight() - size.height) / 2 });
        visible = true;
      } catch {
        // O arquivo continua disponível como anexo do PDF.
      }
    }
    if (!visible) embeddedOnly.push(name);
    if (!visible || (embedOriginals && path !== "relacao-de-despesas.pdf")) {
      await result.attach(bytes, name, path.toLowerCase().endsWith(".pdf") ? { mimeType: "application/pdf" } : {});
    }
  }
  if (embeddedOnly.length) {
    const font = await result.embedFont(StandardFonts.Helvetica);
    for (let i = 0; i < embeddedOnly.length; i += 35) {
      const page = result.addPage(PageSizes.A4);
      page.drawText("Arquivos incorporados ao PDF", { x: 48, y: 782, font, size: 15 });
      page.drawText("Abra a lista de anexos do leitor de PDF para acessar os arquivos abaixo.", { x: 48, y: 754, font, size: 10 });
      embeddedOnly.slice(i, i + 35).forEach((name, j) => {
        const text = name.replace(/[^\x20-\xff]/g, " ").slice(0, 94);
        page.drawText(text, { x: 48, y: 724 - j * 18, font, size: 9 });
      });
    }
  }
  return result.save();
}
