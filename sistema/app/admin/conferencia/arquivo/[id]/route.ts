import { account } from "../../../../../lib/auth";
import { database } from "../../../../../lib/database.mjs";

export async function GET(request: Request, context: RouteContext<"/admin/conferencia/arquivo/[id]">) {
  const user = await account();
  if (user?.role !== "admin") return new Response(null, { status: 403 });

  const id = Number((await context.params).id);
  const query = new URL(request.url).searchParams;
  const type = query.get("tipo");
  if (!Number.isSafeInteger(id) || id < 1 || (type !== "nota" && type !== "comprovante")) {
    return new Response(null, { status: 404 });
  }

  const sql = type === "nota"
    ? "SELECT pdf FROM expenses WHERE id = ?"
    : "SELECT pdf FROM accounting_receipts WHERE expense_id = ?";
  const row = database().prepare(sql).get(id) as { pdf: Uint8Array } | undefined;
  if (!row?.pdf) return new Response(null, { status: 404 });

  const disposition = query.get("visualizar") === "1" ? "inline" : "attachment";
  return new Response(Buffer.from(row.pdf), {
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "frame-ancestors 'self'",
      "Content-Type": "application/pdf",
      "Content-Disposition": `${disposition}; filename="${type}-${id}.pdf"`,
    },
  });
}
