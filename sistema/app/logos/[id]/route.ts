import { entityLogo } from "../../../lib/logos";

export async function GET(_request: Request, context: RouteContext<"/logos/[id]">) {
  const id = Number((await context.params).id);
  const logo = Number.isSafeInteger(id) && id > 0 ? entityLogo(id) : undefined;
  if (!logo) return new Response(null, { status: 404 });
  return new Response(Buffer.from(logo.content), {
    headers: { "Content-Type": logo.media_type, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" },
  });
}
