import { z } from "zod";
import { database } from "./database.mjs";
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

export async function readPdf(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size < 16 || file.size > maxPdfSize) return;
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
    const expense = database().prepare(`INSERT INTO expenses(entity_id,creditor_id,year,month,invoice,issued,cents,description,pdf)
      VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(entity_id,creditor_id,invoice,issued) DO NOTHING`)
      .run(user.entity_id, creditor.id, data.year, month, data.invoice, data.issued, data.value, data.description, pdf);
    if (!expense.changes) return "duplicate";
    if (receipt) database().prepare("INSERT INTO accounting_receipts(expense_id,pdf,uploaded_by) VALUES (?,?,?)")
      .run(expense.lastInsertRowid, receipt, user.id);
    insertExpenseAttachments(expense.lastInsertRowid, user.id, attachments);
    database().prepare("INSERT INTO audit(expense_id,user_id,action) VALUES (?,?,'draft')")
      .run(expense.lastInsertRowid, user.id);
    return "saved";
  });
}

export function changeStatus(user: Actor, id: number, publish: boolean, reason: string | null) {
  return transaction(() => {
    const next = publish ? "published" : "withdrawn";
    const current = publish ? "draft" : "published";
    const result = database().prepare("UPDATE expenses SET status = ? WHERE id = ? AND entity_id = ? AND status = ?")
      .run(next, id, user.entity_id, current);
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

export function internalExpenses(entity: number, requestedPage: number) {
  const db = database();
  const pageSize = 10;
  const { total } = db.prepare("SELECT count(*) AS total FROM expenses WHERE entity_id = ?").get(entity) as { total: number };
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Number.isSafeInteger(requestedPage) ? Math.min(pages, Math.max(1, requestedPage)) : 1;
  const expenses = db.prepare(`SELECT ${expenseColumns},
    EXISTS(SELECT 1 FROM accounting_receipts r WHERE r.expense_id = x.id) AS has_receipt,
    x.status <> 'withdrawn'
      AND NOT EXISTS(SELECT 1 FROM accounting_years y WHERE y.entity_id=x.entity_id AND y.year=x.year AND y.closed_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM accounting_reports r WHERE r.entity_id=x.entity_id AND r.year=x.year
        AND x.month BETWEEN r.month AND coalesce(r.end_month,r.month) AND r.closed_at IS NOT NULL) AS can_upload_receipt
    ${expenseFrom} WHERE x.entity_id = ? ORDER BY x.year DESC,x.month DESC,x.issued DESC,x.id DESC LIMIT ? OFFSET ?`)
    .all(entity, pageSize, (page - 1) * pageSize) as (Expense & { has_receipt: number; can_upload_receipt: number })[];
  return { expenses, page, pages };
}
export function publicExpenses(entity: number, year: number | null, month: number | null, creditor: string) {
  return database().prepare(`SELECT ${expenseColumns} ${expenseFrom} WHERE x.entity_id = ? AND x.status = 'published'
    AND (? IS NULL OR x.year = ?) AND (? IS NULL OR x.month = ?)
    ORDER BY c.name, x.year DESC, x.month DESC, x.issued DESC, x.id DESC`)
    .all(entity, year, year, month, month)
    .map(row => row as Expense)
    .filter(row => normalize(row.creditor).includes(normalize(creditor)));
}

export const normalize = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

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
