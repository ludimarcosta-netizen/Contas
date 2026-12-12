import { account } from "../../../../../lib/auth";
import { database } from "../../../../../lib/database.mjs";

export async function GET(request: Request, { params }: RouteContext<"/painel/prestacoes/arquivos/[id]">) {
  const user = await account();
  const id = Number((await params).id);
  const type = new URL(request.url).searchParams.get("tipo");
  if (user?.role !== "entity" || !Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 });
  const sql = type === "oficio" ? "SELECT letter AS pdf FROM accounting_reports WHERE id = ? AND entity_id = ?"
    : type === "complemento" ? "SELECT supporting_pdf AS pdf FROM accounting_reports WHERE id = ? AND entity_id = ?"
    : type === "comprovante" ? `SELECT p.pdf FROM accounting_receipts p JOIN expenses x ON x.id = p.expense_id
        WHERE x.id = ? AND x.entity_id = ?` : null;
  const row = sql && database().prepare(sql).get(id, user.entity_id) as { pdf: Uint8Array | null } | undefined;
  if (!row || !row.pdf) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(row.pdf), { headers: {
    "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${type}-${id}.pdf"`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
