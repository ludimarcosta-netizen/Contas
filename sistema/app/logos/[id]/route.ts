import { entityLogo } from "../../../lib/logos";

export async function GET(request: Request, context: RouteContext<"/logos/[id]">) {
  const id = Number((await context.params).id);
  const logo = Number.isSafeInteger(id) && id > 0 ? entityLogo(id) : undefined;
  const revision = new URL(request.url).searchParams.get("v");
  if (!logo || (revision !== null && revision !== logo.revision)) {
    return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  return new Response(Buffer.from(logo.content), {
    headers: { "Content-Type": logo.media_type, "X-Content-Type-Options": "nosniff", "Cache-Control": revision === null ? "no-store" : "public, max-age=31536000, immutable" },
  });
}
