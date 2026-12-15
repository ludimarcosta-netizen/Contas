import { accountingPeriod, formatDate, money } from "../app/format";
import { database, normalize } from "./database.mjs";
import { hashBytes, inspectPdf } from "./pdf-inspect";

export type AlertSeverity = "critical" | "warning" | "info";

export const CONFERENCE_ALERTS = {
  DUPLICATE_INVOICE_PARCELS: {
    code: "DUPLICATE_INVOICE_PARCELS",
    severity: "critical",
    label: "Mesma nota em mais de uma parcela",
    shortLabel: "Nota em mais de uma parcela",
  },
  DUPLICATE_PDF_HASH: {
    code: "DUPLICATE_PDF_HASH",
    severity: "critical",
    label: "Mesmo PDF anexado em mais de um lançamento",
    shortLabel: "PDF repetido",
  },
  DUPLICATE_RECEIPT_HASH: {
    code: "DUPLICATE_RECEIPT_HASH",
    severity: "critical",
    label: "Mesmo comprovante bancário reutilizado",
    shortLabel: "Comprovante repetido",
  },
  CROSS_ENTITY_DOCUMENT: {
    code: "CROSS_ENTITY_DOCUMENT",
    severity: "critical",
    label: "Mesma nota ou PDF em outra entidade",
    shortLabel: "Cruzamento entre entidades",
  },
  INCOMPLETE_PDF_PAGES: {
    code: "INCOMPLETE_PDF_PAGES",
    severity: "critical",
    label: "PDF incompleto ou ilegível",
    shortLabel: "PDF incompleto",
  },
  POSSIBLE_DOUBLE_PAYMENT: {
    code: "POSSIBLE_DOUBLE_PAYMENT",
    severity: "warning",
    label: "Possível pagamento em dobro",
    shortLabel: "Possível pagamento em dobro",
  },
  ISSUE_OUTSIDE_PARCEL: {
    code: "ISSUE_OUTSIDE_PARCEL",
    severity: "warning",
    label: "Emissão fora do período da parcela",
    shortLabel: "Emissão fora da parcela",
  },
  INVOICE_SEQUENCE_ANOMALY: {
    code: "INVOICE_SEQUENCE_ANOMALY",
    severity: "warning",
    label: "Sequência numérica atípica do credor",
    shortLabel: "Sequência atípica",
  },
  NON_FISCAL_DOCUMENT: {
    code: "NON_FISCAL_DOCUMENT",
    severity: "warning",
    label: "Documento não fiscal",
    shortLabel: "Documento não fiscal",
  },
  ACCOUNTING_PENDING: {
    code: "ACCOUNTING_PENDING",
    severity: "warning",
    label: "Pendência de prestação ou retirada",
    shortLabel: "Pendência / retirada",
  },
  EXCEEDS_BUDGET: {
    code: "EXCEEDS_BUDGET",
    severity: "warning",
    label: "Despesas acima do repasse ou termo",
    shortLabel: "Acima do repasse/termo",
  },
  SIMILAR_CREDITOR_NAMES: {
    code: "SIMILAR_CREDITOR_NAMES",
    severity: "warning",
    label: "Credores com nomes muito parecidos",
    shortLabel: "Credores parecidos",
  },
  GENERIC_INVOICE_ID: {
    code: "GENERIC_INVOICE_ID",
    severity: "info",
    label: "Identificação genérica do documento",
    shortLabel: "Documento genérico",
  },
} as const satisfies Record<string, { code: string; severity: AlertSeverity; label: string; shortLabel: string }>;

export type ConferenceAlertCode = keyof typeof CONFERENCE_ALERTS;

export type ConferenceAlertItem = {
  code: ConferenceAlertCode;
  severity: AlertSeverity;
  label: string;
  detail: string;
};

export type ConferenceGlobalAlert = ConferenceAlertItem & {
  entityId: number;
  entityName: string;
  year: number | null;
  fundingTerm: string | null;
};

export type ConferenceEntry = {
  id: number;
  entityId: number;
  entityName: string;
  creditorId: number;
  creditorName: string;
  year: number;
  month: number;
  parcelKey: string;
  parcelLabel: string;
  parcelStart: number;
  parcelEnd: number;
  reportId: number | null;
  reportClosed: boolean;
  reportProtocol: string | null;
  reportDeliveredExternally: boolean;
  invoice: string;
  normalizedInvoice: string;
  issued: string;
  cents: number;
  description: string;
  documentType: "invoice" | "boleto" | "receipt" | "tariff";
  status: "draft" | "published" | "withdrawn";
  fundingTerm: string | null;
  hasReceipt: boolean;
  pdfHash: string;
  pageCount: number;
  declaredPages: number | null;
  sourceFile: string | null;
  sourcePages: string | null;
  withdrawnReason: string | null;
  alerts: ConferenceAlertItem[];
};

export type ConferenceCreditorGroup = {
  key: string;
  entityId: number;
  entityName: string;
  creditorId: number;
  creditorName: string;
  totalCents: number;
  activeCents: number;
  entryCount: number;
  criticalCount: number;
  warningCount: number;
  infoCount: number;
  similarCreditors: string[];
  entries: ConferenceEntry[];
};

export type ConferenceAlertCount = {
  code: ConferenceAlertCode;
  severity: AlertSeverity;
  label: string;
  shortLabel: string;
  count: number;
};

export type ConferenceFilterOptions = {
  entityId?: number | null;
  year?: number | null;
  term?: string;
  search?: string;
  onlyAlerts?: boolean;
  alertCode?: ConferenceAlertCode | "";
  includeWithdrawn?: boolean;
  upToMonth?: number | null;
};

export type ConferenceReport = {
  filters: {
    entityId: number | null;
    entityName: string | null;
    year: number | null;
    term: string;
    search: string;
    onlyAlerts: boolean;
    alertCode: ConferenceAlertCode | "";
    includeWithdrawn: boolean;
    upToMonth: number | null;
  };
  entities: { id: number; name: string }[];
  availableYears: number[];
  availableTerms: { entityId: number; year: number; number: string; title: string; cents: number }[];
  summary: {
    creditorCount: number;
    entryCount: number;
    activeCount: number;
    withdrawnCount: number;
    totalCents: number;
    activeCents: number;
    transferCents: number | null;
    termsCents: number | null;
    criticalCount: number;
    warningCount: number;
    infoCount: number;
    entriesWithAlerts: number;
  };
  alertCounts: ConferenceAlertCount[];
  globalAlerts: ConferenceGlobalAlert[];
  creditors: ConferenceCreditorGroup[];
  priorityAlerts: {
    entryId: number;
    entityName: string;
    creditorName: string;
    invoice: string;
    issued: string;
    parcelLabel: string;
    cents: number;
    alert: ConferenceAlertItem;
  }[];
};

const GENERIC_TOKENS = new Set([
  "",
  "0",
  "sn",
  "s/n",
  "semnumero",
  "semn",
  "recibo",
  "boleto",
  "tarifa",
  "pix",
  "ted",
  "doc",
  "fatura",
  "comprovante",
  "-",
]);

export function normalizeInvoice(raw: string): string {
  let value = normalize(raw).trim();
  value = value.replace(/^(?:nfs-e|nf-e|nfc-e|nfse|nfe|nfce|nota\s*fiscal|nf|fatura|boleto|recibo)\b\s*/gi, "");
  value = value.replace(/^(?:n[º°o]?\.?)\s*/gi, "");
  value = value.replace(/[\s./-]+/g, "");
  if (/^\d+$/.test(value)) {
    value = value.replace(/^0+(?=\d)/, "");
  }
  return value;
}

export function isGenericInvoice(raw: string): boolean {
  const lowered = normalize(raw).replace(/\s+/g, "");
  if (GENERIC_TOKENS.has(lowered)) return true;
  const norm = normalizeInvoice(raw);
  return norm === "" || norm === "0" || GENERIC_TOKENS.has(norm);
}

const LEGAL_SUFFIXES = new Set(["ltda", "limitada", "me", "epp", "eireli", "mei", "sa", "ss", "s/a"]);

export function normalizeCreditorKey(raw: string): string {
  const cleaned = normalize(raw)
    .replace(/[^a-z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(token => token && !LEGAL_SUFFIXES.has(token));
  return cleaned.join(" ");
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  if (Math.abs(a.length - b.length) > 2) return 99;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const curr = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const val = Math.min(curr[j - 1]! + 1, prev[j]! + 1, prev[j - 1]! + cost);
      curr.push(val);
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > 2) return 99;
    for (let j = 0; j <= b.length; j += 1) prev[j] = curr[j]!;
  }
  return prev[b.length]!;
}

export function areCreditorNamesSimilar(a: string, b: string): boolean {
  const keyA = normalizeCreditorKey(a);
  const keyB = normalizeCreditorKey(b);
  if (!keyA || !keyB) return false;
  if (keyA === keyB) return true;
  if (keyA.length >= 6 && keyB.length >= 6) {
    const maxDist = Math.min(keyA.length, keyB.length) >= 10 ? 2 : 1;
    if (levenshtein(keyA, keyB) <= maxDist) return true;
  }
  const tokensA = keyA.split(" ");
  const tokensB = keyB.split(" ");
  const [shorter, longer] = tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  if (shorter.length >= 2 && longer.length > shorter.length) {
    const prefixMatch = shorter.every((token, index) => longer[index]!.startsWith(token));
    if (prefixMatch) return true;
  }
  return false;
}

type RawExpenseRow = {
  id: number;
  entity_id: number;
  entity_name: string;
  creditor_id: number;
  creditor_name: string;
  year: number;
  month: number;
  invoice: string;
  issued: string;
  cents: number;
  description: string;
  document_type: "invoice" | "boleto" | "receipt" | "tariff";
  status: "draft" | "published" | "withdrawn";
  funding_term: string | null;
  has_receipt: number;
  source_file: string | null;
  source_pages: string | null;
  withdrawn_reason: string | null;
  pdf_hash: string | null;
  page_count: number | null;
  declared_pages: number | null;
};

type RawReportRow = {
  id: number;
  entity_id: number;
  year: number;
  month: number;
  end_month: number;
  closed_at: string | null;
  protocol: string | null;
  delivered_externally: number;
};

function pushAlert(target: ConferenceAlertItem[], code: ConferenceAlertCode, detail: string) {
  if (target.some(item => item.code === code && item.detail === detail)) return;
  const meta = CONFERENCE_ALERTS[code];
  target.push({ code, severity: meta.severity, label: meta.label, detail });
}

export async function buildConferenceIndex(options: ConferenceFilterOptions = {}): Promise<ConferenceReport> {
  const db = database();
  const entityId = options.entityId ?? null;
  const year = options.year ?? null;
  const term = (options.term ?? "").trim();
  const search = (options.search ?? "").trim();
  const onlyAlerts = Boolean(options.onlyAlerts);
  const alertCode = options.alertCode ?? "";
  const includeWithdrawn = options.includeWithdrawn ?? true;
  const upToMonth = options.upToMonth ?? null;

  const allEntities = db.prepare("SELECT id, name FROM entities ORDER BY name").all() as { id: number; name: string }[];
  const selectedEntity = entityId ? allEntities.find(e => e.id === entityId) ?? null : null;

  const availableYears = (
    db.prepare("SELECT DISTINCT year FROM expenses WHERE (? IS NULL OR entity_id = ?) ORDER BY year DESC")
      .all(entityId, entityId) as { year: number }[]
  ).map(row => row.year);

  const availableTerms = db.prepare(`SELECT entity_id AS entityId, year, number, title, cents FROM funding_terms
    WHERE (? IS NULL OR entity_id = ?) AND (? IS NULL OR year = ?) ORDER BY year DESC, number`)
    .all(entityId, entityId, year, year) as { entityId: number; year: number; number: string; title: string; cents: number }[];

  // Carrega metadados de TODAS as despesas (sem BLOB) para suportar cruzamento entre entidades (regra 4)
  const rawRows = db.prepare(`SELECT
    x.id, x.entity_id, e.name AS entity_name, x.creditor_id, c.name AS creditor_name,
    x.year, x.month, x.invoice, x.issued, x.cents, x.description,
    COALESCE(i.document_kind, x.document_type) AS document_type, x.status, x.funding_term,
    EXISTS(SELECT 1 FROM accounting_receipts r WHERE r.expense_id = x.id) AS has_receipt,
    i.source_file, i.source_pages,
    (SELECT a.reason FROM audit a WHERE a.expense_id = x.id AND a.action = 'withdrawn' ORDER BY a.id DESC LIMIT 1) AS withdrawn_reason,
    p.pdf_hash, p.page_count, p.declared_pages
    FROM expenses x
    JOIN entities e ON e.id = x.entity_id
    JOIN creditors c ON c.id = x.creditor_id
    LEFT JOIN administrative_imports i ON i.expense_id = x.id
    LEFT JOIN expense_pdf_inspection p ON p.expense_id = x.id
    ORDER BY e.name, c.name, x.year DESC, x.month ASC, x.issued ASC, x.id ASC`)
    .all() as RawExpenseRow[];

  // Popula cache expense_pdf_inspection sob demanda, lendo um BLOB por vez
  const selectPdfStmt = db.prepare("SELECT pdf FROM expenses WHERE id = ?");
  const upsertInspectionStmt = db.prepare(`INSERT INTO expense_pdf_inspection(expense_id, pdf_hash, page_count, declared_pages)
    VALUES (?,?,?,?)
    ON CONFLICT(expense_id) DO UPDATE SET pdf_hash = excluded.pdf_hash, page_count = excluded.page_count,
      declared_pages = excluded.declared_pages, inspected_at = CURRENT_TIMESTAMP`);

  for (const row of rawRows) {
    if (row.pdf_hash !== null && row.page_count !== null) continue;
    const blob = selectPdfStmt.get(row.id) as { pdf: Uint8Array } | undefined;
    if (!blob) continue;
    const inspected = await inspectPdf(blob.pdf);
    row.pdf_hash = inspected.hash;
    row.page_count = inspected.pageCount;
    row.declared_pages = inspected.declaredPages;
    upsertInspectionStmt.run(row.id, inspected.hash, inspected.pageCount, inspected.declaredPages);
  }

  // Relatórios de fechamento real para resolver o intervalo de cada parcela
  const reports = db.prepare(`SELECT id, entity_id, year, month, coalesce(end_month, month) AS end_month,
    closed_at, protocol, delivered_externally
    FROM accounting_reports ORDER BY entity_id, year, month`).all() as RawReportRow[];
  const reportsByEntityYear = new Map<string, RawReportRow[]>();
  for (const report of reports) {
    const k = `${report.entity_id}:${report.year}`;
    const list = reportsByEntityYear.get(k) ?? [];
    list.push(report);
    reportsByEntityYear.set(k, list);
  }

  // Exercícios que usam prestação de contas (para regra 10 de comprovante pendente)
  const managedYears = new Set(
    (db.prepare("SELECT entity_id, year FROM accounting_years").all() as { entity_id: number; year: number }[])
      .map(r => `${r.entity_id}:${r.year}`),
  );
  const receiptYears = new Set(
    (db.prepare(`SELECT DISTINCT x.entity_id, x.year FROM accounting_receipts r
      JOIN expenses x ON x.id = r.expense_id`).all() as { entity_id: number; year: number }[])
      .map(r => `${r.entity_id}:${r.year}`),
  );

  // Constrói entradas normalizadas
  const allEntries: ConferenceEntry[] = rawRows.map(row => {
    const yearReports = reportsByEntityYear.get(`${row.entity_id}:${row.year}`) ?? [];
    const matchedReport = yearReports.find(r => row.month >= r.month && row.month <= r.end_month) ?? null;
    const parcelStart = matchedReport ? matchedReport.month : row.month;
    const parcelEnd = matchedReport ? matchedReport.end_month : row.month;
    const parcelKey = matchedReport
      ? `report:${matchedReport.id}`
      : `month:${row.year}-${String(row.month).padStart(2, "0")}`;
    const parcelLabel = accountingPeriod(row.year, parcelStart, parcelEnd);
    return {
      id: row.id,
      entityId: row.entity_id,
      entityName: row.entity_name,
      creditorId: row.creditor_id,
      creditorName: row.creditor_name,
      year: row.year,
      month: row.month,
      parcelKey,
      parcelLabel,
      parcelStart,
      parcelEnd,
      reportId: matchedReport?.id ?? null,
      reportClosed: Boolean(matchedReport?.closed_at),
      reportProtocol: matchedReport?.protocol ?? null,
      reportDeliveredExternally: Boolean(matchedReport?.delivered_externally),
      invoice: row.invoice,
      normalizedInvoice: normalizeInvoice(row.invoice),
      issued: row.issued,
      cents: row.cents,
      description: row.description,
      documentType: row.document_type,
      status: row.status,
      fundingTerm: row.funding_term,
      hasReceipt: Boolean(row.has_receipt),
      pdfHash: row.pdf_hash ?? "",
      pageCount: row.page_count ?? 0,
      declaredPages: row.declared_pages,
      sourceFile: row.source_file,
      sourcePages: row.source_pages,
      withdrawnReason: row.withdrawn_reason,
      alerts: [],
    };
  });

  // Escopo principal (entidade/exercício/upToMonth antes dos filtros visuais)
  const scopedEntries = allEntries.filter(entry => {
    if (entityId !== null && entry.entityId !== entityId) return false;
    if (year !== null && entry.year !== year) return false;
    if (upToMonth !== null && entry.month > upToMonth) return false;
    return true;
  });
  const scopedActive = scopedEntries.filter(entry => entry.status !== "withdrawn");

  // --- Regra 4: Cruzamento entre entidades (usa allEntries ativos) ---
  const allActive = allEntries.filter(entry => entry.status !== "withdrawn");
  const crossByPdf = new Map<string, ConferenceEntry[]>();
  const crossByDoc = new Map<string, ConferenceEntry[]>();
  for (const entry of allActive) {
    if (entry.pdfHash) {
      const list = crossByPdf.get(entry.pdfHash) ?? [];
      list.push(entry);
      crossByPdf.set(entry.pdfHash, list);
    }
    if (!isGenericInvoice(entry.invoice)) {
      const creditorKey = normalizeCreditorKey(entry.creditorName);
      if (creditorKey) {
        const docKey = `${creditorKey}|${entry.normalizedInvoice}|${entry.issued}`;
        const list = crossByDoc.get(docKey) ?? [];
        list.push(entry);
        crossByDoc.set(docKey, list);
      }
    }
  }

  for (const entry of scopedActive) {
    const matchesPdf = (crossByPdf.get(entry.pdfHash) ?? []).filter(other => other.entityId !== entry.entityId);
    const creditorKey = normalizeCreditorKey(entry.creditorName);
    const matchesDoc = !isGenericInvoice(entry.invoice) && creditorKey
      ? (crossByDoc.get(`${creditorKey}|${entry.normalizedInvoice}|${entry.issued}`) ?? []).filter(other => other.entityId !== entry.entityId)
      : [];
    const seenIds = new Set<number>();
    const combined: ConferenceEntry[] = [];
    for (const other of [...matchesPdf, ...matchesDoc]) {
      if (!seenIds.has(other.id)) {
        seenIds.add(other.id);
        combined.push(other);
      }
    }
    if (combined.length > 0) {
      const refs = combined.slice(0, 4).map(o => `${o.entityName} (ID ${o.id}, ${o.parcelLabel}, doc. ${o.invoice})`);
      pushAlert(entry.alerts, "CROSS_ENTITY_DOCUMENT", `Mesmo documento/PDF também lançado em: ${refs.join("; ")}.`);
    }
  }

  // --- Regra 1: Mesma nota em mais de uma parcela (dentro da entidade) ---
  const byCreditorInvoice = new Map<string, ConferenceEntry[]>();
  for (const entry of scopedActive) {
    if (isGenericInvoice(entry.invoice)) continue;
    const key = `${entry.entityId}|${entry.creditorId}|${entry.normalizedInvoice}`;
    const list = byCreditorInvoice.get(key) ?? [];
    list.push(entry);
    byCreditorInvoice.set(key, list);
  }
  for (const group of byCreditorInvoice.values()) {
    if (group.length < 2) continue;
    const distinctParcels = new Set(group.map(item => item.parcelKey));
    for (const entry of group) {
      const others = group.filter(item => item.id !== entry.id);
      const listStr = others
        .slice(0, 4)
        .map(o => `${o.parcelLabel} (ID ${o.id}, emissão ${formatDate(o.issued)}, ${money(o.cents)})`)
        .join("; ");
      const prefix = distinctParcels.size > 1
        ? `Mesma nota cadastrada em ${distinctParcels.size} parcelas`
        : "Nota repetida na mesma parcela";
      pushAlert(entry.alerts, "DUPLICATE_INVOICE_PARCELS", `${prefix}: também em ${listStr}.`);
    }
  }

  // --- Regra 2: Mesmo PDF anexado em mais de um lançamento (dentro da entidade) ---
  const byEntityPdf = new Map<string, ConferenceEntry[]>();
  for (const entry of scopedActive) {
    if (!entry.pdfHash) continue;
    const key = `${entry.entityId}|${entry.pdfHash}`;
    const list = byEntityPdf.get(key) ?? [];
    list.push(entry);
    byEntityPdf.set(key, list);
  }
  for (const group of byEntityPdf.values()) {
    if (group.length < 2) continue;
    for (const entry of group) {
      const others = group.filter(item => item.id !== entry.id);
      const listStr = others
        .slice(0, 4)
        .map(o => `${o.creditorName} — doc. ${o.invoice} (${o.parcelLabel}, ID ${o.id})`)
        .join("; ");
      pushAlert(entry.alerts, "DUPLICATE_PDF_HASH", `Arquivo PDF idêntico (SHA-256) anexado em: ${listStr}.`);
    }
  }

  // --- Regra 3: Mesmo comprovante bancário reutilizado ---
  const receiptStmt = db.prepare("SELECT pdf FROM accounting_receipts WHERE expense_id = ?");
  const byReceiptHash = new Map<string, ConferenceEntry[]>();
  for (const entry of scopedActive) {
    if (!entry.hasReceipt) continue;
    const row = receiptStmt.get(entry.id) as { pdf: Uint8Array } | undefined;
    if (!row) continue;
    const rHash = hashBytes(row.pdf);
    const key = `${entry.entityId}|${rHash}`;
    const list = byReceiptHash.get(key) ?? [];
    list.push(entry);
    byReceiptHash.set(key, list);
  }
  for (const group of byReceiptHash.values()) {
    if (group.length < 2) continue;
    for (const entry of group) {
      const others = group.filter(item => item.id !== entry.id);
      const listStr = others
        .slice(0, 4)
        .map(o => `${o.creditorName} — doc. ${o.invoice} (${o.parcelLabel}, ID ${o.id})`)
        .join("; ");
      pushAlert(entry.alerts, "DUPLICATE_RECEIPT_HASH", `Mesmo comprovante bancário anexado também em: ${listStr}.`);
    }
  }

  // --- Regra 6: Possível pagamento em dobro (mesmo credor + mesmo valor + mesma data ou parcela, nº nota distinto) ---
  const byDoubleDate = new Map<string, ConferenceEntry[]>();
  const byDoubleParcel = new Map<string, ConferenceEntry[]>();
  for (const entry of scopedActive) {
    const kDate = `${entry.entityId}|${entry.creditorId}|${entry.cents}|${entry.issued}`;
    const listDate = byDoubleDate.get(kDate) ?? [];
    listDate.push(entry);
    byDoubleDate.set(kDate, listDate);

    const kParcel = `${entry.entityId}|${entry.creditorId}|${entry.cents}|${entry.parcelKey}`;
    const listParcel = byDoubleParcel.get(kParcel) ?? [];
    listParcel.push(entry);
    byDoubleParcel.set(kParcel, listParcel);
  }
  for (const group of [...byDoubleDate.values(), ...byDoubleParcel.values()]) {
    if (group.length < 2) continue;
    for (const entry of group) {
      const distinctOthers = group.filter(
        other => other.id !== entry.id && (other.normalizedInvoice !== entry.normalizedInvoice || isGenericInvoice(entry.invoice)),
      );
      if (!distinctOthers.length) continue;
      const listStr = distinctOthers
        .slice(0, 3)
        .map(o => `doc. ${o.invoice} (${o.parcelLabel}, emissão ${formatDate(o.issued)}, ID ${o.id})`)
        .join("; ");
      pushAlert(
        entry.alerts,
        "POSSIBLE_DOUBLE_PAYMENT",
        `Mesmo credor e valor (${money(entry.cents)}) na mesma data/parcela com outro lançamento: ${listStr}.`,
      );
    }
  }

  // --- Regra 8: Sequência numérica atípica do credor ---
  const byCreditorYearInvoices = new Map<string, ConferenceEntry[]>();
  for (const entry of scopedActive) {
    if (entry.documentType !== "invoice" || !/^\d+$/.test(entry.normalizedInvoice)) continue;
    const key = `${entry.entityId}|${entry.creditorId}|${entry.year}`;
    const list = byCreditorYearInvoices.get(key) ?? [];
    list.push(entry);
    byCreditorYearInvoices.set(key, list);
  }
  for (const list of byCreditorYearInvoices.values()) {
    if (list.length < 2) continue;
    const sorted = [...list].sort((a, b) => Number(a.normalizedInvoice) - Number(b.normalizedInvoice));
    for (let i = 1; i < sorted.length; i += 1) {
      const lowerNum = sorted[i - 1]!;
      const higherNum = sorted[i]!;
      if (Number(higherNum.normalizedInvoice) > Number(lowerNum.normalizedInvoice) && higherNum.issued < lowerNum.issued) {
        pushAlert(
          higherNum.alerts,
          "INVOICE_SEQUENCE_ANOMALY",
          `Nota ${higherNum.invoice} (${formatDate(higherNum.issued)}) tem número maior que a nota ${lowerNum.invoice} (${formatDate(lowerNum.issued)}) emitida depois.`,
        );
        pushAlert(
          lowerNum.alerts,
          "INVOICE_SEQUENCE_ANOMALY",
          `Nota ${lowerNum.invoice} (${formatDate(lowerNum.issued)}) tem número menor que a nota ${higherNum.invoice} (${formatDate(higherNum.issued)}) emitida antes.`,
        );
      }
    }
  }

  // --- Regras por lançamento individual (5, 7, 9, 10, 13) ---
  for (const entry of scopedEntries) {
    if (entry.status === "withdrawn") {
      const reason = entry.withdrawnReason ? ` Motivo: ${entry.withdrawnReason}` : "";
      pushAlert(entry.alerts, "ACCOUNTING_PENDING", `Lançamento retirado.${reason}`);
      continue;
    }

    // Regra 5: PDF incompleto ou ilegível
    if (entry.pageCount === 0) {
      pushAlert(entry.alerts, "INCOMPLETE_PDF_PAGES", "Não foi possível ler as páginas do PDF anexado.");
    } else if (entry.declaredPages !== null && entry.pageCount < entry.declaredPages) {
      pushAlert(
        entry.alerts,
        "INCOMPLETE_PDF_PAGES",
        `O PDF tem ${entry.pageCount} página(s), mas o texto indica ${entry.declaredPages} páginas.`,
      );
    }

    // Regra 7: Emissão fora do período da parcela
    const issueYear = Number(entry.issued.slice(0, 4));
    const issueMonth = Number(entry.issued.slice(5, 7));
    if (issueYear !== entry.year || issueMonth > entry.parcelEnd || issueMonth < entry.parcelStart - 1) {
      pushAlert(
        entry.alerts,
        "ISSUE_OUTSIDE_PARCEL",
        `Emitido em ${formatDate(entry.issued)}, fora do intervalo esperado para ${entry.parcelLabel}.`,
      );
    }

    // Regra 9: Documento não fiscal
    if (entry.documentType !== "invoice") {
      const tipo = entry.documentType === "boleto" ? "boleto" : entry.documentType === "receipt" ? "recibo" : "tarifa bancária";
      pushAlert(entry.alerts, "NON_FISCAL_DOCUMENT", `Lançamento classificado como ${tipo} em vez de nota fiscal.`);
    }

    // Regra 10: Pendência de prestação
    if (entry.status === "draft") {
      pushAlert(entry.alerts, "ACCOUNTING_PENDING", "Lançamento salvo em rascunho (ainda não publicado).");
    } else if (!entry.hasReceipt) {
      const ymKey = `${entry.entityId}:${entry.year}`;
      if (managedYears.has(ymKey) || receiptYears.has(ymKey)) {
        pushAlert(entry.alerts, "ACCOUNTING_PENDING", "Comprovante bancário pendente na prestação.");
      }
    }

    // Regra 13: Identificação genérica
    if (isGenericInvoice(entry.invoice)) {
      pushAlert(entry.alerts, "GENERIC_INVOICE_ID", `Número de documento genérico ("${entry.invoice}").`);
    }
  }

  // --- Regras globais (11: Teto financeiro, 12: Credores parecidos) ---
  const globalAlerts: ConferenceGlobalAlert[] = [];

  // Regra 11: Despesas publicadas > Repasse ou Termo
  const transfers = db.prepare(`SELECT t.entity_id, e.name AS entity_name, t.year, t.cents
    FROM municipal_transfers t JOIN entities e ON e.id = t.entity_id
    WHERE (? IS NULL OR t.entity_id = ?) AND (? IS NULL OR t.year = ?)`)
    .all(entityId, entityId, year, year) as { entity_id: number; entity_name: string; year: number; cents: number }[];

  for (const transfer of transfers) {
    const publishedSum = scopedActive
      .filter(e => e.entityId === transfer.entity_id && e.year === transfer.year && e.status === "published")
      .reduce((sum, e) => sum + e.cents, 0);
    if (publishedSum > transfer.cents) {
      globalAlerts.push({
        code: "EXCEEDS_BUDGET",
        severity: "warning",
        label: CONFERENCE_ALERTS.EXCEEDS_BUDGET.label,
        detail: `Despesas publicadas em ${transfer.year} (${money(publishedSum)}) superam o valor repassado (${money(transfer.cents)}) em ${money(publishedSum - transfer.cents)}.`,
        entityId: transfer.entity_id,
        entityName: transfer.entity_name,
        year: transfer.year,
        fundingTerm: null,
      });
    }
  }

  const termsRows = db.prepare(`SELECT f.entity_id, e.name AS entity_name, f.year, f.number, f.title, f.cents
    FROM funding_terms f JOIN entities e ON e.id = f.entity_id
    WHERE (? IS NULL OR f.entity_id = ?) AND (? IS NULL OR f.year = ?)`)
    .all(entityId, entityId, year, year) as { entity_id: number; entity_name: string; year: number; number: string; title: string; cents: number }[];

  for (const termRow of termsRows) {
    if (term && termRow.number !== term) continue;
    const termSum = scopedActive
      .filter(e => e.entityId === termRow.entity_id && e.year === termRow.year && e.fundingTerm === termRow.number && e.status === "published")
      .reduce((sum, e) => sum + e.cents, 0);
    if (termSum > termRow.cents) {
      globalAlerts.push({
        code: "EXCEEDS_BUDGET",
        severity: "warning",
        label: CONFERENCE_ALERTS.EXCEEDS_BUDGET.label,
        detail: `Termo ${termRow.number} (${termRow.title}) em ${termRow.year}: despesas (${money(termSum)}) superam o valor destinado (${money(termRow.cents)}) em ${money(termSum - termRow.cents)}.`,
        entityId: termRow.entity_id,
        entityName: termRow.entity_name,
        year: termRow.year,
        fundingTerm: termRow.number,
      });
    }
  }

  // Regra 12: Credores com nomes muito parecidos na mesma entidade
  const similarPairsByCreditorKey = new Map<string, Set<string>>();
  const creditorsByEntity = new Map<number, { entityName: string; map: Map<number, string> }>();
  for (const entry of scopedEntries) {
    const holder = creditorsByEntity.get(entry.entityId) ?? { entityName: entry.entityName, map: new Map() };
    holder.map.set(entry.creditorId, entry.creditorName);
    creditorsByEntity.set(entry.entityId, holder);
  }
  for (const [entId, holder] of creditorsByEntity.entries()) {
    const list = Array.from(holder.map.entries()).map(([id, name]) => ({ id, name }));
    for (let i = 0; i < list.length; i += 1) {
      for (let j = i + 1; j < list.length; j += 1) {
        const a = list[i]!;
        const b = list[j]!;
        if (!areCreditorNamesSimilar(a.name, b.name)) continue;
        globalAlerts.push({
          code: "SIMILAR_CREDITOR_NAMES",
          severity: "warning",
          label: CONFERENCE_ALERTS.SIMILAR_CREDITOR_NAMES.label,
          detail: `Possível duplicidade de cadastro de credor: "${a.name}" e "${b.name}".`,
          entityId: entId,
          entityName: holder.entityName,
          year,
          fundingTerm: null,
        });
        const setA = similarPairsByCreditorKey.get(`${entId}:${a.id}`) ?? new Set();
        setA.add(b.name);
        similarPairsByCreditorKey.set(`${entId}:${a.id}`, setA);

        const setB = similarPairsByCreditorKey.get(`${entId}:${b.id}`) ?? new Set();
        setB.add(a.name);
        similarPairsByCreditorKey.set(`${entId}:${b.id}`, setB);
      }
    }
  }

  // --- Filtragem visual final ---
  const searchNorm = normalize(search);
  const preVisualEntries = scopedEntries.filter(entry => {
    if (!includeWithdrawn && entry.status === "withdrawn") return false;
    if (term && entry.fundingTerm !== term) return false;
    if (searchNorm) {
      const hay = normalize(`${entry.creditorName} ${entry.invoice} ${entry.description} ${entry.parcelLabel} ${entry.entityName}`);
      if (!hay.includes(searchNorm)) return false;
    }
    return true;
  });

  // Contagem dos 13 indicadores no recorte antes de filtrar por tipo específico
  const countsMap = new Map<ConferenceAlertCode, number>();
  for (const code of Object.keys(CONFERENCE_ALERTS) as ConferenceAlertCode[]) countsMap.set(code, 0);
  for (const entry of preVisualEntries) {
    const uniqueCodes = new Set(entry.alerts.map(a => a.code));
    for (const code of uniqueCodes) countsMap.set(code, (countsMap.get(code) ?? 0) + 1);
  }
  for (const g of globalAlerts) {
    if (!term || !g.fundingTerm || g.fundingTerm === term) {
      countsMap.set(g.code, (countsMap.get(g.code) ?? 0) + 1);
    }
  }

  const visibleEntries = preVisualEntries.filter(entry => {
    if (onlyAlerts && entry.alerts.length === 0) return false;
    if (alertCode && !entry.alerts.some(a => a.code === alertCode)) return false;
    return true;
  });

  // Agrupar por credor
  const creditorMap = new Map<string, ConferenceCreditorGroup>();
  for (const entry of visibleEntries) {
    const key = `${entry.entityId}:${entry.creditorId}`;
    let group = creditorMap.get(key);
    if (!group) {
      group = {
        key,
        entityId: entry.entityId,
        entityName: entry.entityName,
        creditorId: entry.creditorId,
        creditorName: entry.creditorName,
        totalCents: 0,
        activeCents: 0,
        entryCount: 0,
        criticalCount: 0,
        warningCount: 0,
        infoCount: 0,
        similarCreditors: Array.from(similarPairsByCreditorKey.get(key) ?? []),
        entries: [],
      };
      creditorMap.set(key, group);
    }
    group.entries.push(entry);
    group.entryCount += 1;
    group.totalCents += entry.cents;
    if (entry.status !== "withdrawn") group.activeCents += entry.cents;
    for (const a of entry.alerts) {
      if (a.severity === "critical") group.criticalCount += 1;
      else if (a.severity === "warning") group.warningCount += 1;
      else group.infoCount += 1;
    }
  }

  const creditors = Array.from(creditorMap.values()).sort((a, b) => {
    const nameCmp = a.creditorName.localeCompare(b.creditorName, "pt-BR");
    return nameCmp !== 0 ? nameCmp : a.entityName.localeCompare(b.entityName, "pt-BR");
  });

  const priorityAlerts: ConferenceReport["priorityAlerts"] = [];
  let criticalCount = 0;
  let warningCount = 0;
  let infoCount = 0;
  let entriesWithAlerts = 0;
  let totalCents = 0;
  let activeCents = 0;
  let activeCount = 0;
  let withdrawnCount = 0;

  for (const entry of visibleEntries) {
    totalCents += entry.cents;
    if (entry.status === "withdrawn") withdrawnCount += 1;
    else {
      activeCount += 1;
      activeCents += entry.cents;
    }
    if (entry.alerts.length > 0) entriesWithAlerts += 1;
    for (const alert of entry.alerts) {
      if (alert.severity === "critical") {
        criticalCount += 1;
        priorityAlerts.push({
          entryId: entry.id,
          entityName: entry.entityName,
          creditorName: entry.creditorName,
          invoice: entry.invoice,
          issued: entry.issued,
          parcelLabel: entry.parcelLabel,
          cents: entry.cents,
          alert,
        });
      } else if (alert.severity === "warning") {
        warningCount += 1;
      } else {
        infoCount += 1;
      }
    }
  }
  for (const g of globalAlerts) {
    if (g.severity === "critical") criticalCount += 1;
    else if (g.severity === "warning") warningCount += 1;
    else infoCount += 1;
  }

  const transferCents = transfers.length
    ? transfers.reduce((sum, t) => sum + t.cents, 0)
    : null;
  const relevantTerms = term ? termsRows.filter(t => t.number === term) : termsRows;
  const termsCents = relevantTerms.length
    ? relevantTerms.reduce((sum, t) => sum + t.cents, 0)
    : null;

  const alertCounts: ConferenceAlertCount[] = (Object.keys(CONFERENCE_ALERTS) as ConferenceAlertCode[]).map(code => ({
    ...CONFERENCE_ALERTS[code],
    count: countsMap.get(code) ?? 0,
  }));

  return {
    filters: {
      entityId,
      entityName: selectedEntity?.name ?? null,
      year,
      term,
      search,
      onlyAlerts,
      alertCode,
      includeWithdrawn,
      upToMonth,
    },
    entities: allEntities,
    availableYears,
    availableTerms,
    summary: {
      creditorCount: creditors.length,
      entryCount: visibleEntries.length,
      activeCount,
      withdrawnCount,
      totalCents,
      activeCents,
      transferCents,
      termsCents,
      criticalCount,
      warningCount,
      infoCount,
      entriesWithAlerts,
    },
    alertCounts,
    globalAlerts,
    creditors,
    priorityAlerts,
  };
}
