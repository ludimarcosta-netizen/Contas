import {
  PageSizes, PDFDocument, StandardFonts, beginText, endText, moveText, popGraphicsState, pushGraphicsState,
  rgb, setFillingColor, setFontAndSize, setWordSpacing, showText, type PDFFont, type PDFImage,
} from "pdf-lib";
import sharp from "sharp";
import { formatDate, money } from "../app/format";
import { letterContent, type LetterContent } from "./letter-content";
import type { Stationery } from "./stationery";
import { letterhead, type Company } from "./letterhead";
type Letter = {
  company: Company; logo?: Uint8Array; representative: string; period: string; date: string;
  position?: string | null; accumulated?: number;
  content?: LetterContent; stationery?: Stationery | null;
  object: string; agreement: string; authorization: string | null; transfer: number | null; introduction: string;
  expenses: { creditor: string; invoice: string; issued: string; cents: number }[];
};
const navy = rgb(0, 0.137, 0.286), gold = rgb(0.584, 0.486, 0.239);
const ink = rgb(0.10, 0.14, 0.18), muted = rgb(0.32, 0.38, 0.43);
const line = rgb(0.84, 0.87, 0.90), shade = rgb(0.96, 0.97, 0.98), white = rgb(1, 1, 1);
const margin = 48, width = PageSizes.A4[0] - 2 * margin;
const validChar = (font: PDFFont, char: string) => {
  try { font.encodeText(char); return true; } catch { return false; }
};

function wrap(text: string, font: PDFFont, size: number, maxWidth: number) {
  return text.replace(/\u00a0/g, " ").normalize("NFC").split(/\r?\n/).flatMap(paragraph => {
    const safe = [...paragraph].filter(char => validChar(font, char)).join("");
    const lines: string[] = [];
    let current = "";
    for (const word of safe.trim().split(/\s+/)) {
      if (current && font.widthOfTextAtSize(current + " " + word, size) > maxWidth) {
        lines.push(current);
        current = "";
      }
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        for (const char of word) {
          if (font.widthOfTextAtSize(current + char, size) > maxWidth) { lines.push(current); current = ""; }
          current += char;
        }
      } else {
        current = current ? current + " " + word : word;
      }
    }
    return [...lines, current];
  });
}

export async function buildAccountingFiles(data: Letter) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Ofício e relação de despesas — Prestação de contas");
  pdf.setAuthor(data.company.name);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logo: PDFImage | undefined;
  if (data.logo) {
    try {
      const png = await sharp(Buffer.from(data.logo), { limitInputPixels: 36_000_000 })
        .resize({ width: 330, height: 180, fit: "inside", withoutEnlargement: true }).png().toBuffer();
      logo = await pdf.embedPng(png);
    } catch (error) {
      console.warn("Logo da entidade indisponível para o timbre.", error instanceof Error ? error.name : "");
    }
  }
  const branding = letterhead(data.company, data.stationery);
  const footerLines = branding.footer ? wrap(branding.footer, regular, 8, width) : [];
  const footerTop = 45 + footerLines.length * 10;
  let page = pdf.addPage(PageSizes.A4);
  let y = 0;

  function stationery() {
    const top = PageSizes.A4[1] - margin;
    const left = logo ? margin + 103 : margin;
    if (logo) {
      const scale = Math.min(89 / logo.width, 54 / logo.height);
      page.drawImage(logo, { x: margin + (89 - logo.width * scale) / 2, y: top - 53,
        width: logo.width * scale, height: logo.height * scale });
    }
    y = top - 13;
    for (const item of wrap(data.company.name, bold, 13, margin + width - left)) {
      page.drawText(item, { x: left, y, size: 13, font: bold, color: navy });
      y -= 16;
    }
    if (branding.header) {
      for (const item of wrap(branding.header, regular, 9, margin + width - left)) {
        page.drawText(item, { x: left, y, size: 9, font: regular, color: muted });
        y -= 12;
      }
    }
    y = Math.min(y - 3, top - 65);
    page.drawLine({ start: { x: margin, y }, end: { x: margin + width, y }, thickness: 1.2, color: gold });
    y -= 26;
  }
  function newPage() { page = pdf.addPage(PageSizes.A4); stationery(); }

  function paragraph(text: string, font = regular, size = 11, color = ink, justify = false) {
    if (!text) return;
    for (const block of text.split(/\r?\n/)) {
      const lines = wrap(block, font, size, width);
      for (const [index, item] of lines.entries()) {
        if (y < footerTop + 15) newPage();
        const gaps = item.split(" ").length - 1;
        if (justify && index < lines.length - 1 && gaps) {
          const spacing = Math.max(0, width - font.widthOfTextAtSize(item, size)) / gaps;
          const fontKey = page.node.newFontDictionary(font.name, font.ref);
          page.pushOperators(pushGraphicsState(), beginText(), setFillingColor(color), setFontAndSize(fontKey, size),
            setWordSpacing(spacing), moveText(margin, y), showText(font.encodeText(item)), endText(), popGraphicsState());
        } else {
          page.drawText(item, { x: margin, y, size, font, color });
        }
        y -= size + 5;
      }
    }
    y -= 6;
  }

  stationery();
  const total = data.expenses.reduce((sum, row) => sum + row.cents, 0);
  const content = data.content ?? letterContent({ ...data, date: formatDate(data.date), total });
  paragraph(content.title.toLocaleUpperCase("pt-BR"), bold, 15, navy);
  paragraph(content.date);
  paragraph(content.recipient);
  paragraph(content.subject, bold);
  paragraph(content.introduction, regular, 11, ink, true);
  paragraph(content.details);
  paragraph(content.total, bold);
  if (y < footerTop + 112) newPage();
  y -= 18;
  paragraph(content.closing);
  y -= 27;
  paragraph(content.representative, bold);
  paragraph(content.position, regular, 10, muted);

  const widths = [63, 220, 121, width - 404];
  const xs = widths.map((_, index) => margin + widths.slice(0, index).reduce((sum, value) => sum + value, 0));
  function header() {
    paragraph("RELAÇÃO DE DESPESAS", bold, 15, navy);
    paragraph(data.period);
    page.drawRectangle({ x: margin, y: y - 23, width, height: 23, color: navy });
    ["Emissão", "Credor", "Documento", "Valor"].forEach((title, i) => {
      const x = i === 3 ? margin + width - 7 - bold.widthOfTextAtSize(title, 9) : xs[i] + 7;
      page.drawText(title, { x, y: y - 15, font: bold, size: 9, color: white });
    });
    y -= 23;
  }

  const letterPages = pdf.getPageCount();
  newPage();
  header();
  for (const [index, expense] of data.expenses.entries()) {
    const cells = [formatDate(expense.issued), expense.creditor, expense.invoice, money(expense.cents)]
      .map((value, i) => wrap(value, regular, 9, widths[i] - 14));
    const height = Math.max(...cells.map(cell => cell.length)) * 13 + 10;
    if (y - height < footerTop + 17) { newPage(); header(); }
    if (index % 2 === 0) page.drawRectangle({ x: margin, y: y - height, width, height, color: shade });
    cells.forEach((cell, i) => cell.forEach((value, row) => {
      const x = i === 3 ? margin + width - 7 - regular.widthOfTextAtSize(value, 9) : xs[i] + 7;
      page.drawText(value, { x, y: y - 15 - row * 13, font: regular, size: 9, color: ink });
    }));
    y -= height;
    page.drawLine({ start: { x: margin, y }, end: { x: margin + width, y }, thickness: .4, color: line });
  }
  if (y < footerTop + 45) { newPage(); header(); }
  y -= 20;
  const totalText = money(total);
  page.drawText("Total do período", { x: margin + 7, y, font: bold, size: 10, color: navy });
  page.drawText(totalText, { x: margin + width - 7 - bold.widthOfTextAtSize(totalText, 10), y, font: bold, size: 10, color: navy });

  const pages = pdf.getPages();
  const sections = [pages.slice(0, letterPages), pages.slice(letterPages)];
  for (const section of sections) section.forEach((item, index) => {
    const text = `Página ${index + 1} de ${section.length}`;
    item.drawLine({ start: { x: margin, y: footerTop }, end: { x: margin + width, y: footerTop }, thickness: .5, color: line });
    footerLines.forEach((value, row) => item.drawText(value, { x: margin, y: footerTop - 12 - row * 10,
      size: 8, font: regular, color: muted }));
    item.drawText(text, { x: margin + width - regular.widthOfTextAtSize(text, 8), y: 31, size: 8, font: regular, color: muted });
  });
  async function section(start: number, count: number) {
    const result = await PDFDocument.create();
    result.setAuthor(data.company.name);
    const selected = await result.copyPages(pdf, Array.from({ length: count }, (_, i) => start + i));
    for (const page of selected) result.addPage(page);
    return result.save();
  }
  const [letter, relation] = await Promise.all([section(0, letterPages), section(letterPages, pages.length - letterPages)]);
  return { letter, relation };
}
