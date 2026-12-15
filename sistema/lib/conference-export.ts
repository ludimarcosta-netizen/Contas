import { PDFDocument, PageSizes, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import { documentLabels, formatDate, money, months } from "../app/format";
import { type ConferenceReport } from "./conference";

const navy = rgb(0, 0.137, 0.286);
const gold = rgb(0.584, 0.486, 0.239);
const ink = rgb(0.06, 0.08, 0.1);
const muted = rgb(0.32, 0.38, 0.43);
const line = rgb(0.84, 0.87, 0.9);
const shade = rgb(0.96, 0.97, 0.98);
const danger = rgb(0.655, 0.125, 0.153);
const amber = rgb(0.65, 0.42, 0.05);
const margin = 40;
const pageWidth = PageSizes.A4[0];
const pageHeight = PageSizes.A4[1];
const contentWidth = pageWidth - 2 * margin;

function safeText(font: PDFFont, text: string): string {
  const clean = text.replace(/\u00a0/g, " ").replace(/[\u2013\u2014]/g, "-").normalize("NFC");
  let out = "";
  for (const ch of clean) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += " ";
    }
  }
  return out;
}

function wrapText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const safe = safeText(font, text);
  const lines: string[] = [];
  for (const paragraph of safe.split(/\r?\n/)) {
    let current = "";
    for (const word of paragraph.trim().split(/\s+/)) {
      if (!word) continue;
      if (current && font.widthOfTextAtSize(`${current} ${word}`, size) > maxWidth) {
        lines.push(current);
        current = "";
      }
      if (font.widthOfTextAtSize(word, size) > maxWidth) {
        for (const ch of word) {
          if (font.widthOfTextAtSize(current + ch, size) > maxWidth) {
            lines.push(current);
            current = "";
          }
          current += ch;
        }
      } else {
        current = current ? `${current} ${word}` : word;
      }
    }
    lines.push(current);
  }
  return lines.length ? lines : [""];
}

export async function buildConferencePdf(
  report: ConferenceReport,
  options?: { highlightParcelKey?: string; periodLabel?: string },
): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Índice de Conferência — Controle Interno");
  pdf.setAuthor("Portal de Transparência das Entidades");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

  let page = pdf.addPage(PageSizes.A4);
  let y = pageHeight - margin;
  const footerLimit = 44;

  function addNewPage() {
    page = pdf.addPage(PageSizes.A4);
    y = pageHeight - margin;
  }

  function ensureSpace(needed: number) {
    if (y - needed < footerLimit) addNewPage();
  }

  function drawWrapped(text: string, font: PDFFont, size: number, color = ink, x = margin, maxW = contentWidth, extraGap = 2) {
    const lines = wrapText(text, font, size, maxW);
    for (const item of lines) {
      ensureSpace(size + 5);
      page.drawText(item, { x, y, size, font, color });
      y -= size + 4;
    }
    y -= extraGap;
  }

  function sectionTitle(title: string) {
    ensureSpace(32);
    y -= 6;
    page.drawText(safeText(bold, title), { x: margin, y, size: 12, font: bold, color: navy });
    y -= 5;
    page.drawLine({ start: { x: margin, y }, end: { x: margin + contentWidth, y }, thickness: 1, color: gold });
    y -= 14;
  }

  // Cabeçalho
  drawWrapped("ÍNDICE DE CONFERÊNCIA — CONTROLE INTERNO", bold, 15, navy, margin, contentWidth, 1);
  const scopeParts = [
    report.filters.entityName ?? "Todas as entidades",
    report.filters.year ? `Exercício ${report.filters.year}` : "Todos os exercícios",
    options?.periodLabel ? `Parcela: ${options.periodLabel}` : null,
    report.filters.term ? `Termo: ${report.filters.term}` : null,
  ].filter(Boolean);
  drawWrapped(scopeParts.join(" · "), regular, 10, muted, margin, contentWidth, 6);

  // Resumo numérico
  sectionTitle("1. Resumo do escopo");
  const transferInfo = report.summary.transferCents !== null ? ` · Repassado: ${money(report.summary.transferCents)}` : "";
  const termInfo = report.summary.termsCents !== null ? ` · Destinado em termos: ${money(report.summary.termsCents)}` : "";
  drawWrapped(
    `Credores: ${report.summary.creditorCount} · Lançamentos: ${report.summary.entryCount} (${report.summary.activeCount} ativos, ${report.summary.withdrawnCount} retirados)`,
    regular,
    9.5,
    ink,
  );
  drawWrapped(
    `Valor ativo: ${money(report.summary.activeCents)}${transferInfo}${termInfo}`,
    bold,
    9.5,
    navy,
  );
  drawWrapped(
    `Avisos detectados — Críticos: ${report.summary.criticalCount} · Atenção: ${report.summary.warningCount} · Informativos: ${report.summary.infoCount}`,
    bold,
    9.5,
    report.summary.criticalCount > 0 ? danger : report.summary.warningCount > 0 ? amber : navy,
    margin,
    contentWidth,
    4,
  );

  // Quadro das 13 verificações
  sectionTitle("2. Indicadores de conferência (13 verificações)");
  for (const item of report.alertCounts) {
    ensureSpace(14);
    const sevLabel = item.severity === "critical" ? "[CRÍTICO]" : item.severity === "warning" ? "[ATENÇÃO]" : "[INFO]";
    const color = item.count === 0 ? muted : item.severity === "critical" ? danger : item.severity === "warning" ? amber : navy;
    const text = safeText(regular, `${sevLabel} ${item.label}: ${item.count}`);
    page.drawText(text, { x: margin, y, size: 8.5, font: item.count > 0 ? bold : regular, color });
    y -= 13;
  }

  // Alertas globais
  if (report.globalAlerts.length > 0) {
    sectionTitle("3. Alertas financeiros e cadastrais");
    for (const g of report.globalAlerts) {
      drawWrapped(`• [${g.entityName}] ${g.label}: ${g.detail}`, regular, 8.5, amber, margin, contentWidth, 2);
    }
  }

  // Alertas prioritários (críticos)
  if (report.priorityAlerts.length > 0) {
    sectionTitle("4. Ocorrências críticas prioritárias");
    for (const item of report.priorityAlerts) {
      drawWrapped(
        `• ${item.creditorName} — Doc. ${item.invoice} (${item.parcelLabel}, ${formatDate(item.issued)}, ${money(item.cents)}, ID ${item.entryId}): ${item.alert.detail}`,
        regular,
        8.5,
        danger,
        margin,
        contentWidth,
        3,
      );
    }
  }

  // Índice completo por credor
  sectionTitle("Índice completo de notas por credor");
  if (report.creditors.length === 0) {
    drawWrapped("Nenhum lançamento encontrado para os filtros selecionados.", regular, 9.5, muted);
  } else {
    const colWidths = [110, 62, 108, 72, contentWidth - 352];
    const colX = colWidths.map((_, i) => margin + colWidths.slice(0, i).reduce((acc, w) => acc + w, 0));

    for (const group of report.creditors) {
      ensureSpace(48);
      page.drawRectangle({ x: margin, y: y - 16, width: contentWidth, height: 18, color: shade });
      const titleLeft = safeText(bold, `${group.creditorName}${report.filters.entityId ? "" : ` (${group.entityName})`}`);
      const titleRight = safeText(bold, `${group.entryCount} lançamento(s) · ${money(group.activeCents)}`);
      page.drawText(titleLeft.slice(0, 58), { x: margin + 5, y: y - 11, size: 9, font: bold, color: navy });
      const rightW = bold.widthOfTextAtSize(titleRight, 9);
      page.drawText(titleRight, { x: margin + contentWidth - 5 - rightW, y: y - 11, size: 9, font: bold, color: navy });
      y -= 20;

      if (group.similarCreditors.length > 0) {
        drawWrapped(`Nomes semelhantes cadastrados: ${group.similarCreditors.join(", ")}`, regular, 8, amber, margin + 4, contentWidth - 8, 2);
      }

      // Cabeçalho das colunas
      ensureSpace(16);
      page.drawRectangle({ x: margin, y: y - 13, width: contentWidth, height: 14, color: navy });
      ["Parcela", "Emissão", "Documento", "Valor", "Avisos"].forEach((label, i) => {
        const lx = i === 3
          ? colX[i]! + colWidths[i]! - 6 - bold.widthOfTextAtSize(label, 7.5)
          : colX[i]! + 4;
        page.drawText(label, { x: lx, y: y - 10, size: 7.5, font: bold, color: rgb(1, 1, 1) });
      });
      y -= 16;

      for (const entry of group.entries) {
        const docText = `${documentLabels[entry.documentType]} ${entry.invoice}${entry.fundingTerm ? ` (T. ${entry.fundingTerm})` : ""}`;
        const parcelPrefix = options?.highlightParcelKey && entry.parcelKey === options.highlightParcelKey ? "[Atual] " : "";
        const parcelText = `${parcelPrefix}${entry.parcelLabel}`;
        const alertsText = entry.alerts.length
          ? entry.alerts.map(a => `${a.label}: ${a.detail}`).join(" | ")
          : "Sem avisos";

        const parcelLines = wrapText(parcelText, regular, 7.5, colWidths[0]! - 8);
        const docLines = wrapText(docText, regular, 7.5, colWidths[2]! - 8);
        const alertLines = wrapText(alertsText, regular, 7.5, colWidths[4]! - 8);
        const maxLines = Math.max(parcelLines.length, docLines.length, alertLines.length, 1);
        const rowHeight = maxLines * 10 + 5;

        ensureSpace(rowHeight + 4);
        const rowY = y - 9;
        parcelLines.forEach((l, idx) => page.drawText(l, { x: colX[0]! + 4, y: rowY - idx * 10, size: 7.5, font: regular, color: ink }));
        page.drawText(formatDate(entry.issued), { x: colX[1]! + 4, y: rowY, size: 7.5, font: regular, color: ink });
        docLines.forEach((l, idx) => page.drawText(l, { x: colX[2]! + 4, y: rowY - idx * 10, size: 7.5, font: regular, color: ink }));
        const valStr = money(entry.cents);
        const valW = bold.widthOfTextAtSize(valStr, 7.5);
        page.drawText(valStr, { x: colX[3]! + colWidths[3]! - 6 - valW, y: rowY, size: 7.5, font: bold, color: entry.status === "withdrawn" ? muted : ink });
        const alertColor = entry.alerts.some(a => a.severity === "critical")
          ? danger
          : entry.alerts.some(a => a.severity === "warning")
            ? amber
            : muted;
        alertLines.forEach((l, idx) => page.drawText(l, { x: colX[4]! + 4, y: rowY - idx * 10, size: 7.5, font: regular, color: alertColor }));

        y -= rowHeight;
        page.drawLine({ start: { x: margin, y: y + 2 }, end: { x: margin + contentWidth, y: y + 2 }, thickness: 0.3, color: line });
      }
      y -= 8;
    }
  }

  const totalPages = pdf.getPageCount();
  for (let i = 0; i < totalPages; i += 1) {
    const p = pdf.getPage(i);
    const footer = `Página ${i + 1} de ${totalPages}`;
    const fw = regular.widthOfTextAtSize(footer, 8);
    p.drawText(footer, { x: pageWidth - margin - fw, y: 22, size: 8, font: regular, color: muted });
  }

  return pdf.save();
}

function csvCell(raw: string | number | null | undefined): string {
  let value = raw === null || raw === undefined ? "" : String(raw);
  if (/^[=+\-@\t\r]/.test(value)) value = `'${value}`;
  if (/[;"\r\n]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function buildConferenceCsv(report: ConferenceReport): string {
  const headers = [
    "Entidade",
    "Credor",
    "Parcela",
    "Competencia",
    "Termo",
    "ID",
    "Tipo",
    "Documento",
    "Emissao",
    "Valor",
    "Situacao",
    "Comprovante",
    "PaginasPDF",
    "PaginasDeclaradas",
    "SeveridadeMax",
    "Avisos",
    "OrigemArquivo",
    "OrigemPaginas",
  ];
  const lines = [headers.join(";")];
  for (const group of report.creditors) {
    for (const entry of group.entries) {
      const maxSeverity = entry.alerts.some(a => a.severity === "critical")
        ? "Critico"
        : entry.alerts.some(a => a.severity === "warning")
          ? "Atencao"
          : entry.alerts.length
            ? "Informativo"
            : "Sem avisos";
      const statusLabel = entry.status === "published" ? "Publicado" : entry.status === "draft" ? "Rascunho" : "Retirado";
      const comp = `${months[entry.month - 1]}/${entry.year}`;
      const avisos = entry.alerts.map(a => `${a.label}: ${a.detail}`).join(" | ");
      lines.push(
        [
          csvCell(entry.entityName),
          csvCell(entry.creditorName),
          csvCell(entry.parcelLabel),
          csvCell(comp),
          csvCell(entry.fundingTerm ?? ""),
          csvCell(entry.id),
          csvCell(documentLabels[entry.documentType]),
          csvCell(entry.invoice),
          csvCell(formatDate(entry.issued)),
          csvCell((entry.cents / 100).toFixed(2).replace(".", ",")),
          csvCell(statusLabel),
          csvCell(entry.hasReceipt ? "Sim" : "Nao"),
          csvCell(entry.pageCount),
          csvCell(entry.declaredPages ?? ""),
          csvCell(maxSeverity),
          csvCell(avisos),
          csvCell(entry.sourceFile ?? ""),
          csvCell(entry.sourcePages ?? ""),
        ].join(";"),
      );
    }
  }
  return "\uFEFF" + lines.join("\r\n");
}

export function buildInternalNoteSummary(
  report: ConferenceReport,
  periodLabel: string,
  highlightParcelKey?: string,
): string {
  const lines: string[] = [];
  lines.push(`ÍNDICE DE CONFERÊNCIA — CONTROLE INTERNO (${periodLabel})`);
  lines.push("");
  lines.push(
    `Escopo acumulado até a parcela: ${report.summary.creditorCount} credor(es), ${report.summary.entryCount} lançamento(s) (${report.summary.activeCount} ativo(s), ${report.summary.withdrawnCount} retirado(s)), total ativo de ${money(report.summary.activeCents)}.`,
  );
  if (report.summary.transferCents !== null) {
    lines.push(`Repasse municipal registrado no exercício: ${money(report.summary.transferCents)}.`);
  }
  lines.push(
    `Alertas encontrados — Críticos: ${report.summary.criticalCount} | Atenção: ${report.summary.warningCount} | Informativos: ${report.summary.infoCount}.`,
  );

  if (report.priorityAlerts.length > 0) {
    lines.push("");
    lines.push("OCORRÊNCIAS CRÍTICAS PRIORITÁRIAS:");
    for (const item of report.priorityAlerts.slice(0, 20)) {
      const marker = highlightParcelKey && report.creditors.some(c => c.entries.some(e => e.id === item.entryId && e.parcelKey === highlightParcelKey))
        ? "[Parcela atual] "
        : "";
      lines.push(
        `- ${marker}${item.creditorName} | Doc. ${item.invoice} (${item.parcelLabel}, ${formatDate(item.issued)}, ${money(item.cents)}): ${item.alert.label} — ${item.alert.detail}`,
      );
    }
    if (report.priorityAlerts.length > 20) {
      lines.push(`... e mais ${report.priorityAlerts.length - 20} ocorrência(s) crítica(s) no PDF anexo.`);
    }
  }

  if (report.globalAlerts.length > 0) {
    lines.push("");
    lines.push("ALERTAS FINANCEIROS E CADASTRAIS:");
    for (const g of report.globalAlerts.slice(0, 15)) {
      lines.push(`- ${g.label}: ${g.detail}`);
    }
  }

  const nonCriticalActive = report.alertCounts.filter(a => a.severity !== "critical" && a.count > 0);
  if (nonCriticalActive.length > 0) {
    lines.push("");
    lines.push("OUTROS INDICADORES SINALIZADOS:");
    for (const item of nonCriticalActive) {
      lines.push(`- ${item.label}: ${item.count} ocorrência(s).`);
    }
  }

  if (report.summary.criticalCount === 0 && report.summary.warningCount === 0 && report.summary.infoCount === 0) {
    lines.push("");
    lines.push("Nenhuma inconsistência detectada nas 13 verificações automáticas até esta parcela.");
  }

  lines.push("");
  lines.push("O índice completo de todas as notas por credor acompanha esta Nota Interna em PDF anexo.");

  return lines.join("\n").slice(0, 15_500);
}
