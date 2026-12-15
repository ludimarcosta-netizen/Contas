import { randomUUID } from "node:crypto";
import { database } from "./database.mjs";
import { transaction } from "./expenses";
import type { Expense } from "./expenses";
import type { LetterContent } from "./letter-content";
import { entityStationery } from "./stationery";
import { accountingSourceLimit } from "./accounting-bundle";

type Actor = { id: number; entity_id: number };
export type Report = {
  id: number; year: number; month: number; end_month: number; delivered_externally: number; object: string; agreement: string; closed_at: string | null;
  protocol: string | null; error: string | null; has_letter: number; has_support: number;
  signature_id: string | null; signature_verification: string | null;
  needs_signature: number;
  closed_by: number | null; has_relation: number;
  has_statement: number; has_submission: number;
  attempts: number;
};
export type ReportExpense = Pick<Expense, "id" | "creditor" | "invoice" | "cents" | "month" | "status" | "document_type"> & { has_receipt: number };

export function accountingYears(entity: number) {
  return database().prepare("SELECT year, closed_at FROM accounting_years WHERE entity_id = ? ORDER BY year DESC")
    .all(entity) as { year: number; closed_at: string | null }[];
}

export function accountingReports(entity: number) {
  return database().prepare(`SELECT id, year, month, coalesce(end_month, month) AS end_month, delivered_externally, object, agreement, closed_at, protocol, error, signature_id, signature_verification,
    json_extract(payload, '$.signature.event') IS NOT NULL AS needs_signature,
    closed_by, attempts, expense_relation IS NOT NULL AS has_relation, bank_statement IS NOT NULL AS has_statement,
    submission_pdf IS NOT NULL AS has_submission,
    letter IS NOT NULL AS has_letter, supporting_pdf IS NOT NULL AS has_support
    FROM accounting_reports WHERE entity_id = ? ORDER BY year DESC, month DESC`).all(entity) as Report[];
}

export function reportExpenses(entity: number, year: number, month: number, endMonth: number) {
  return database().prepare(`SELECT x.id, c.name AS creditor, x.invoice, x.cents, x.month, x.status,
    coalesce(i.document_kind, x.document_type) AS document_type,
    EXISTS(SELECT 1 FROM accounting_receipts p WHERE p.expense_id = x.id) AS has_receipt
    FROM expenses x JOIN creditors c ON c.id = x.creditor_id
    LEFT JOIN administrative_imports i ON i.expense_id = x.id
    WHERE x.entity_id = ? AND x.year = ? AND x.month BETWEEN ? AND ? AND x.status <> 'withdrawn' ORDER BY x.month, c.name, x.id`)
    .all(entity, year, month, endMonth) as ReportExpense[];
}

export function openYear(user: Actor, year: number) {
  return database().prepare("INSERT OR IGNORE INTO accounting_years(entity_id,year,opened_by) VALUES (?,?,?)")
    .run(user.entity_id, year, user.id).changes;
}

export function closeYear(user: Actor, year: number) {
  return database().prepare(`UPDATE accounting_years AS y SET closed_at = CURRENT_TIMESTAMP, closed_by = ?
    WHERE entity_id = ? AND year = ? AND closed_at IS NULL
    AND EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = y.entity_id AND r.year = y.year)
    AND NOT EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = y.entity_id AND r.year = y.year AND r.protocol IS NULL AND r.delivered_externally = 0)
    AND NOT EXISTS (SELECT 1 FROM expenses x WHERE x.entity_id = y.entity_id AND x.year = y.year
      AND x.status <> 'withdrawn' AND NOT EXISTS (SELECT 1 FROM accounting_reports r
        WHERE r.entity_id = x.entity_id AND r.year = x.year AND x.month BETWEEN r.month AND coalesce(r.end_month, r.month) AND (r.protocol IS NOT NULL OR r.delivered_externally = 1)))`)
    .run(user.id, user.entity_id, year).changes;
}

export function openReport(user: Actor, year: number, month: number, object: string, agreement: string) {
  return database().prepare(`INSERT INTO accounting_reports(entity_id,year,month,object,agreement,event_id,opened_by,end_month)
    SELECT y.entity_id,y.year,?,?,?,?,?,max(?, coalesce((
      SELECT max(x.month) FROM expenses x WHERE x.entity_id = y.entity_id AND x.year = y.year
        AND x.status <> 'withdrawn'
    ), 0))
    FROM accounting_years y WHERE y.entity_id = ? AND y.year = ? AND y.closed_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = y.entity_id AND r.year = y.year
        AND (r.closed_at IS NULL OR coalesce(r.end_month, r.month) >= ?))`)
    .run(month, object, agreement, randomUUID(), user.id, month, user.entity_id, year, month).changes;
}

export function saveReceipt(user: Actor, expense: number, pdf: Buffer, report?: number) {
  return database().prepare(`INSERT INTO accounting_receipts(expense_id,pdf,uploaded_by)
    SELECT x.id, ?, ? FROM expenses x
    WHERE x.id = ? AND x.entity_id = ? AND x.status <> 'withdrawn'
      AND NOT EXISTS(SELECT 1 FROM accounting_years y WHERE y.entity_id=x.entity_id AND y.year=x.year AND y.closed_at IS NOT NULL)
      AND NOT EXISTS(SELECT 1 FROM accounting_reports r WHERE r.entity_id=x.entity_id AND r.year=x.year
        AND x.month BETWEEN r.month AND coalesce(r.end_month,r.month) AND r.closed_at IS NOT NULL)
      AND (? IS NULL OR EXISTS(SELECT 1 FROM accounting_reports r WHERE r.id=? AND r.entity_id=x.entity_id AND r.year=x.year
        AND x.month BETWEEN r.month AND coalesce(r.end_month,r.month) AND r.closed_at IS NULL))
    ON CONFLICT(expense_id) DO UPDATE SET pdf = excluded.pdf, uploaded_by = excluded.uploaded_by,
      uploaded_at = CURRENT_TIMESTAMP`).run(pdf, user.id, expense, user.entity_id, report ?? null, report ?? null).changes;
}
export function tramitaAccount(entity: number) {
  return (database().prepare("SELECT account_id FROM tramita_accounts WHERE entity_id = ?")
    .get(entity) as { account_id: string } | undefined)?.account_id;
}

export function letterDetails(user: Actor, year: number, endMonth: number) {
  const db = database();
  const member = db.prepare("SELECT name, email, position FROM users WHERE id = ?").get(user.id) as
    { name: string | null; email: string; position: string | null };
  const accumulated = db.prepare(`SELECT coalesce(sum(cents), 0) AS cents FROM expenses
    WHERE entity_id = ? AND year = ? AND month <= ? AND status = 'published'`)
    .get(user.entity_id, year, endMonth) as { cents: number };
  const transfer = db.prepare("SELECT cents FROM municipal_transfers WHERE entity_id = ? AND year = ?")
    .get(user.entity_id, year) as { cents: number } | undefined;
  const authorization = db.prepare("SELECT url FROM municipal_authorizations WHERE entity_id = ? AND year = ? AND position = 1")
    .get(user.entity_id, year) as { url: string } | undefined;
  return { representative: member.name ?? member.email, position: member.position, accumulated: accumulated.cents,
    transfer: transfer?.cents ?? null, authorization: authorization?.url ?? null };
}

export function closeReport(user: Actor, id: number, content: LetterContent, signer: string) {
  return transaction(() => {
    const db = database();
    if (!db.prepare("SELECT 1 FROM users WHERE id = ? AND entity_id = ? AND active = 1 AND tramita_signer_id = ?")
      .get(user.id, user.entity_id, signer)) return "signatario";
    const report = accountingReports(user.entity_id).find(row => row.id === id && !row.closed_at);
    if (!report) return "estado";
    const account = tramitaAccount(user.entity_id);
    if (!account) return "vinculo";
    const expenses = reportExpenses(user.entity_id, report.year, report.month, report.end_month);
    if (!expenses.length) return "semLancamentos";
    const drafts = expenses.some(row => row.status === "draft");
    const receiptsMissing = expenses.some(row => !row.has_receipt);
    if (drafts && receiptsMissing) return "documentos";
    if (drafts) return "rascunhosPendentes";
    if (receiptsMissing) return "recibosPendentes";
    const entity = db.prepare("SELECT name FROM entities WHERE id = ?").get(user.entity_id) as { name: string };
    const size = db.prepare(`SELECT sum(length(x.pdf) + length(p.pdf) + coalesce((
        SELECT sum(length(a.content)) FROM expense_attachments a WHERE a.expense_id=x.id
      ), 0)) AS bytes FROM expenses x
      JOIN accounting_receipts p ON p.expense_id = x.id
      WHERE x.entity_id = ? AND x.year = ? AND x.month BETWEEN ? AND ? AND x.status = 'published'`)
      .get(user.entity_id, report.year, report.month, report.end_month) as { bytes: number };
    const documents = db.prepare(`SELECT coalesce(length(supporting_pdf),0) AS support,
      coalesce(length(bank_statement),0) AS statement FROM accounting_reports WHERE id = ?`).get(id) as
      { support: number; statement: number };
    if (!documents.statement) return "extratoPendente";
    if (size.bytes + documents.support + documents.statement > accountingSourceLimit) return "tamanho";
    const payload = JSON.stringify({
      account, entity: entity.name, ...letterDetails(user, report.year, report.end_month), content,
      signature: { signer, event: randomUUID() },
      deliveryFormat: "pdf",
      stationery: entityStationery(user.entity_id),
      year: report.year, month: report.month, endMonth: report.end_month, object: report.object, agreement: report.agreement,
      expenses,
    });
    db.prepare(`UPDATE accounting_reports SET closed_by = ?, closed_at = CURRENT_TIMESTAMP,
      tramita_account = ?, payload = ? WHERE id = ?`).run(user.id, account, payload, id);
  });
}
