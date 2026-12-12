import { account } from "../../../../../lib/auth";
import { database } from "../../../../../lib/database.mjs";

export async function GET(_: Request, { params }: RouteContext<"/painel/lancamentos/anexos/[id]">) {
  const user = await account();
  const id = Number((await params).id);
  if (user?.role !== "entity" || !Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 });
  const attachment = database().prepare(`SELECT a.name,a.content FROM expense_attachments a
    JOIN expenses x ON x.id = a.expense_id WHERE a.id = ? AND x.entity_id = ?`)
    .get(id, user.entity_id) as { name: string; content: Uint8Array } | undefined;
  if (!attachment) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(attachment.content), { headers: {
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="anexo-${id}"; filename*=UTF-8''${encodeURIComponent(attachment.name).replace(/['()*]/g, char => "%" + char.charCodeAt(0).toString(16))}`,
    "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
  } });
}
