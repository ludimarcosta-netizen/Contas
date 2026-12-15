import { z } from "zod";
import type { ExpenseFilters } from "./expense-filters";
import { database, normalize } from "./database.mjs";
import { insertExpenseAttachments, type ExpenseAttachment } from "./expense-attachments";

const date = z.iso.date();
export const expenseInput = z.object({
  creditor: z.string().trim().min(2).max(160).transform(value => value.normalize("NFC").replace(/\s+/g, " ")),
  year: z.coerce.number().int().min(1900).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  invoice: z.string().trim().min(1).max(60),
  issued: date,
  value: z.string().trim().regex(/^\d{1,9}([,.]\d{1,2})?$/).transform(value => {
    const [whole, fraction = ""] = value.split(/[,.]/);
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  }).pipe(z.number().int().positive()),
  description: z.string().trim().min(3).max(500),
});

export const maxPdfSize = 5 * 1024 * 1024;

export async function readPdf(file: FormDataEntryValue | null, maxBytes = maxPdfSize) {
  if (!(file instanceof File) || file.size < 16 || file.size > maxBytes) return;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!/^%PDF-\d\.\d(?:\r|\n)/.test(bytes.subarray(0, 12).toString("ascii"))) return;
  if (!/%%EOF\s*$/.test(bytes.subarray(-1024).toString("ascii"))) return;
  return bytes;
}

export function transaction<T>(write: () => T): T {
  database().exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    database().exec("COMMIT");
    return result;
  } catch (error) {
    database().exec("ROLLBACK");
    throw error;
  }
}

type Actor = { id: number; entity_id: number };

export function saveExpense(user: Actor, data: z.output<typeof expenseInput>, pdf: Buffer, receipt: Buffer | undefined, attachments: ExpenseAttachment[]) {
  return transaction(() => {
    const issueYear = Number(data.issued.slice(0, 4));
    const managed = database().prepare("SELECT 1 FROM accounting_years WHERE entity_id = ? AND year IN (?,?)")
      .get(user.entity_id, data.year, issueYear);
    if (managed && issueYear !== data.year) return "issue-year";
    const month = managed ? Number(data.issued.slice(5, 7)) : data.month;
    database().prepare("INSERT INTO creditors(entity_id,name) VALUES (?,?) ON CONFLICT(entity_id,name) DO NOTHING")
      .run(user.entity_id, data.creditor);
    const creditor = database().prepare("SELECT id FROM creditors WHERE entity_id = ? AND name = ?")
      .get(user.entity_id, data.creditor) as { id: number };
    const expense = database().prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf,status)
      VALUES (?,?,?,?,?,?,?,?,?,'published') ON CONFLICT(entity_id,creditor_id,invoice,issued) DO NOTHING`)
      .run(user.entity_id, creditor.id, data.year, month, data.invoice, data.issued, data.value, data.description, pdf);
    if (!expense.changes) return "duplicate";
    if (receipt) database().prepare("INSERT INTO accounting_receipts(expense_id,pdf,uploaded_by) VALUES (?,?,?)")
      .run(expense.lastInsertRowid, receipt, user.id);
    insertExpenseAttachments(expense.lastInsertRowid, user.id, attachments);
    database().prepare("INSERT INTO audit(expense_id,user_id,action) VALUES (?,?,'published')")
      .run(expense.lastInsertRowid, user.id);
    return "saved";
  });
}

export function changeStatus(user: Actor, id: number, publish: boolean, reason: string | null) {
  return transaction(() => {
    const next = publish ? "published" : "withdrawn";
    const eligible = publish ? "status = 'draft'" : "status IN ('draft', 'published')";
    const result = database().prepare(`UPDATE expenses SET status = ? WHERE id = ? AND entity_id = ? AND ${eligible}`)
      .run(next, id, user.entity_id);
    if (!result.changes) return false;
    database().prepare("INSERT INTO audit(expense_id,user_id,action,reason) VALUES (?,?,?,?)")
      .run(id, user.id, next, reason);
    return true;
  });
}

export type Expense = {
  id: number; creditor: string; year: number; month: number; invoice: string;
  issued: string; cents: number; description: string; document_type: "invoice" | "boleto" | "receipt" | "tariff"; status: "draft" | "published" | "withdrawn";
};

const expenseColumns = `x.id,c.name AS creditor,x.year,x.month,x.invoice,x.issued,x.cents,x.description,
  COALESCE(i.document_kind,x.document_type) AS document_type,x.status`;
const expenseFrom = `FROM expenses x JOIN creditors c ON c.id = x.creditor_id
  LEFT JOIN administrative_imports i ON i.expense_id = x.id`;

export function internalExpenses(entity: number, filters: ExpenseFilters, requestedPage: number) {
  const db = database();
  const pageSize = 10;
  const search = normalize(filters.search);
  const where = `WHERE x.entity_id = ? AND (? IS NULL OR x.year = ?) AND (? IS NULL OR x.month = ?)
    AND (? IS NULL OR x.status = ?)
    AND (? = '' OR instr(normalize_search(c.name), ?) > 0
      OR instr(normalize_search(x.invoice), ?) > 0 OR instr(normalize_search(x.description), ?) > 0)`;
  const params = [entity, filters.year, filters.year, filters.month, filters.month,
    filters.status, filters.status, search, search, search, search];
  const { total } = db.prepare(`SELECT count(*) AS total FROM expenses x JOIN creditors c ON c.id = x.creditor_id ${where}`)
    .get(...params) as { total: number };
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const expenses = db.prepare(`SELECT ${expenseColumns},
    EXISTS(SELECT 1 FROM accounting_receipts r WHERE r.expense_id = x.id) AS has_receipt,
    x.status <> 'withdrawn'
      AND NOT EXISTS(SELECT 1 FROM accounting_years y WHERE y.entity_id=x.entity_id AND y.year=x.year AND y.closed_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM accounting_reports r WHERE r.entity_id=x.entity_id AND r.year=x.year
        AND x.month BETWEEN r.month AND coalesce(r.end_month,r.month) AND r.closed_at IS NOT NULL) AS can_edit
    ${expenseFrom} ${where} ORDER BY x.year DESC,x.month DESC,x.issued DESC,x.id DESC LIMIT ? OFFSET ?`)
    .all(...params, pageSize, (page - 1) * pageSize) as (Expense & { has_receipt: number; can_edit: number })[];
  return { expenses, page, pages, total };
}
export function publicFundingTerms(entity: number) {
  return database().prepare("SELECT year,number,title,cents FROM funding_terms WHERE entity_id=? ORDER BY year DESC,number")
    .all(entity) as { year: number; number: string; title: string; cents: number }[];
}

export function publicExpenses(entity: number, year: number | null, month: number | null, creditor: string, term: string, requestedPage: number) {
  const db = database();
  const pageSize = 10;
  const filter = `WHERE x.entity_id=? AND x.status='published'
    AND (? IS NULL OR x.year=?) AND (? IS NULL OR x.month=?)
    AND (?='' OR instr(normalize_search(c.name),?)>0) AND (?='' OR x.funding_term=?)`;
  const search = normalize(creditor);
  const params = [entity, year, year, month, month, search, search, term, term];
  const totals = db.prepare(`SELECT count(*) AS count,count(DISTINCT x.creditor_id) AS creditors,
    coalesce(sum(x.cents),0) AS cents ${expenseFrom} ${filter}`).get(...params) as
    { count: number; creditors: number; cents: number };
  const last = Math.max(1, Math.ceil(totals.creditors / pageSize));
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(last, requestedPage)) : 1;
  const rows = db.prepare(`WITH creditors_page AS (
    SELECT DISTINCT c.id,c.name ${expenseFrom} ${filter}
    ORDER BY c.name,c.id LIMIT ? OFFSET ?
  )
    SELECT ${expenseColumns},x.funding_term ${expenseFrom}
    JOIN creditors_page p ON p.id=x.creditor_id ${filter}
    ORDER BY c.name,x.year DESC,x.month DESC,x.issued DESC,x.id DESC`)
    .all(...params, pageSize, (page - 1) * pageSize, ...params) as (Expense & { funding_term: string | null })[];
  return { ...totals, rows, page, last };
}

export { normalize };

export function expenseYears(entity: number) {
  return (database().prepare("SELECT DISTINCT year FROM expenses WHERE entity_id = ? ORDER BY year DESC")
    .all(entity) as { year: number }[]).map(row => row.year);
}

export function entities() {
  return database().prepare(`SELECT e.id,e.name,l.revision AS logo_revision
    FROM entities e LEFT JOIN entity_logos l ON l.entity_id = e.id ORDER BY e.name`).all() as
    { id: number; name: string; logo_revision: string | null }[];
}

export function publishedYears(entity: number) {
  return database().prepare("SELECT DISTINCT year FROM expenses WHERE entity_id = ? AND status = 'published' ORDER BY year DESC")
    .all(entity) as { year: number }[];
}

export function invoicePdf(id: number, owner?: number) {
  return database().prepare(`SELECT pdf FROM expenses WHERE id = ?
    AND (status = 'published' OR entity_id = ?)`).get(id, owner ?? null) as { pdf: Uint8Array } | undefined;
}

export function replaceExpensePdf(user: Actor, id: number, pdf: Buffer, report?: number) {
  return transaction(() => {
    const db = database();
    const updated = db.prepare(`UPDATE expenses AS x SET pdf = ? WHERE id = ? AND entity_id = ? AND status <> 'withdrawn'
      AND (? IS NULL OR EXISTS (SELECT 1 FROM accounting_reports r WHERE r.id = ? AND r.closed_at IS NULL
        AND r.entity_id = x.entity_id AND r.year = x.year AND x.month BETWEEN r.month AND coalesce(r.end_month, r.month)))`)
      .run(pdf, id, user.entity_id, report ?? null, report ?? null).changes;
    if (!updated) return false;
    db.prepare("DELETE FROM expense_pdf_inspection WHERE expense_id = ?").run(id);
    db.prepare("INSERT INTO audit(expense_id,user_id,action) VALUES (?,?,'document_replaced')").run(id, user.id);
    return true;
  });
}
