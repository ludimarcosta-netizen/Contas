import { account } from "../../../lib/auth";
import { invoicePdf } from "../../../lib/expenses";

export async function GET(request: Request, context: RouteContext<"/notas/[id]">) {
  const id = Number((await context.params).id);
  const user = await account();
  const file = Number.isSafeInteger(id) && id > 0 ? invoicePdf(id, user?.role === "entity" ? user.entity_id : undefined) : undefined;
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  if (!file) return new Response("Nota fiscal indisponível.", { status: 404, headers });
  const disposition = new URL(request.url).searchParams.get("visualizar") === "1" ? "inline" : "attachment";
  return new Response(Buffer.from(file.pdf), {
    headers: { ...headers, "Content-Type": "application/pdf", "Content-Security-Policy": "frame-ancestors 'self'", "Content-Disposition": disposition + '; filename="nota-fiscal.pdf"' },
  });
}
