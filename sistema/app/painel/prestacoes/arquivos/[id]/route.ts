import { account } from "../../../../../lib/auth";
import { database } from "../../../../../lib/database.mjs";
import { accountingDocuments, appendOriginalDocuments } from "../../../../../lib/accounting-documents";
import { assembleAccountingPdf } from "../../../../../lib/accounting-bundle";
import { zipSync } from "fflate";

async function completeBundle(id: number, entity: number, pdf: boolean) {
  const report = database().prepare(`SELECT year, month, coalesce(end_month, month) AS end_month,
      letter, expense_relation, supporting_pdf, bank_statement FROM accounting_reports
      WHERE id = ? AND entity_id = ? AND closed_at IS NOT NULL AND letter IS NOT NULL`)
    .get(id, entity) as { year: number; month: number; end_month: number; letter: Uint8Array;
      expense_relation: Uint8Array | null; supporting_pdf: Uint8Array | null; bank_statement: Uint8Array | null } | undefined;
  if (!report || (!pdf && report.bank_statement)) return null;
  const files: Record<string, Uint8Array> = {};
  files[report.expense_relation ? "oficio.pdf" : "oficio-e-relacao-de-despesas.pdf"] = report.letter;
  if (report.expense_relation) files["relacao-de-despesas.pdf"] = report.expense_relation;
  if (report.bank_statement) files["extrato-bancario.pdf"] = report.bank_statement;
  appendOriginalDocuments(files, accountingDocuments(entity, report.year, report.month, report.end_month), report.supporting_pdf);
  if (!pdf) return zipSync(files, { level: 0 });
  return assembleAccountingPdf(files, false);
}

export async function GET(request: Request, { params }: RouteContext<"/painel/prestacoes/arquivos/[id]">) {
  const user = await account();
  const id = Number((await params).id);
  const query = new URL(request.url).searchParams;
  const type = query.get("tipo");
  if (user?.role !== "entity" || !Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 });
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "frame-ancestors 'self'" };
  const disposition = query.get("visualizar") === "1" ? "inline" : "attachment";
  if (type === "conferencia" || type === "pacote") {
    const isPdf = type === "conferencia";
    try {
      const bytes = await completeBundle(id, user.entity_id, isPdf);
      if (!bytes) return new Response(null, { status: 404, headers });
      return new Response(Buffer.from(bytes), { headers: { ...headers,
        "Content-Type": isPdf ? "application/pdf" : "application/zip",
        "Content-Disposition": `${isPdf ? disposition : "attachment"}; filename="prestacao-${id}.${isPdf ? "pdf" : "zip"}"`,
      } });
    } catch {
      return new Response("Não foi possível reunir os PDFs. Confira os documentos nos lançamentos.",
        { status: 422, headers });
    }
  }
  const sql = type === "oficio" ? "SELECT letter AS pdf FROM accounting_reports WHERE id = ? AND entity_id = ?"
    : type === "relacao" ? "SELECT expense_relation AS pdf FROM accounting_reports WHERE id = ? AND entity_id = ?"
    : type === "extrato" ? "SELECT bank_statement AS pdf FROM accounting_reports WHERE id = ? AND entity_id = ?"
    : type === "envio" ? "SELECT submission_pdf AS pdf FROM accounting_reports WHERE id = ? AND entity_id = ?"
    : type === "complemento" ? "SELECT supporting_pdf AS pdf FROM accounting_reports WHERE id = ? AND entity_id = ?"
    : type === "comprovante" ? `SELECT p.pdf FROM accounting_receipts p JOIN expenses x ON x.id = p.expense_id
        WHERE x.id = ? AND x.entity_id = ?` : null;
  const row = sql && database().prepare(sql).get(id, user.entity_id) as { pdf: Uint8Array | null } | undefined;
  if (!row || !row.pdf) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.pdf), { headers: {
    ...headers,
    "Content-Type": "application/pdf", "Content-Disposition": `${disposition}; filename="${type}-${id}.pdf"`,
  } });
}
