import { database } from "./database.mjs";

export type ExpenseAttachment = { name: string; content: Buffer };
const maxBytes = 5 * 1024 * 1024;

export async function readExpenseAttachments(form: FormData) {
  const files = form.getAll("attachments").filter(value => value !== "" && !(value instanceof File && value.size === 0));
  if (files.some(value => !(value instanceof File) || value.size < 1 || value.size > maxBytes)) return;
  const selected = files as File[];
  if (selected.reduce((size, file) => size + file.size, 0) > 20 * 1024 * 1024) return;
  const attachments: ExpenseAttachment[] = [];
  for (const file of selected) {
    const original = file.name.split(/[\\/]/).at(-1)?.replace(/[\p{C}]/gu, "").trim() || "anexo";
    const name = [...original].slice(0, 180).join("");
    attachments.push({ name, content: Buffer.from(await file.arrayBuffer()) });
  }
  return attachments;
}

export function insertExpenseAttachments(expense: number | bigint, member: number, attachments: ExpenseAttachment[]) {
  const insert = database().prepare("INSERT INTO expense_attachments(expense_id,name,content,uploaded_by) VALUES (?,?,?,?)");
  for (const attachment of attachments) insert.run(expense, attachment.name, attachment.content, member);
}

export function expenseAttachments(entity: number, expenseIds: number[]) {
  return database().prepare(`SELECT a.id,a.expense_id,a.name FROM expense_attachments a JOIN expenses x ON x.id=a.expense_id
    WHERE x.entity_id=? AND a.expense_id IN (SELECT value FROM json_each(?)) ORDER BY a.id`).all(entity, JSON.stringify(expenseIds)) as
    { id: number; expense_id: number; name: string }[];
}
