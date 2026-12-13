import { database } from "./database.mjs";

export function accountingDocuments(entity: number, year: number, month: number, endMonth: number) {
  return database().prepare(`SELECT x.id, x.issued, x.pdf, p.pdf AS receipt FROM expenses x
    JOIN accounting_receipts p ON p.expense_id = x.id WHERE x.entity_id = ? AND x.year = ?
    AND x.month BETWEEN ? AND ? AND x.status = 'published' ORDER BY x.id`)
    .all(entity, year, month, endMonth) as { id: number; issued: string; pdf: Uint8Array; receipt: Uint8Array }[];
}

export function appendOriginalDocuments(files: Record<string, Uint8Array>, rows: ReturnType<typeof accountingDocuments>, support: Uint8Array | null) {
  for (const item of rows) {
    files[`despesas/${item.id}-documento.pdf`] = item.pdf;
    files[`despesas/${item.id}-comprovante-bancario.pdf`] = item.receipt;
  }
  const attachments = database().prepare(`SELECT id, expense_id, name, content FROM expense_attachments
    WHERE expense_id IN (SELECT value FROM json_each(?)) ORDER BY expense_id,id`).all(JSON.stringify(rows.map(item => item.id))) as
    { id: number; expense_id: number; name: string; content: Uint8Array }[];
  for (const file of attachments) {
    files[`despesas/${file.expense_id}/anexos/${file.id}-${file.name.replace(/[\\/]/g, "_")}`] = file.content;
  }
  if (support) files["documentacao-complementar.pdf"] = support;
}
