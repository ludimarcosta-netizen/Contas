import { createHmac } from "node:crypto";

export function tramitaRequest(path: "/conta" | "/prestacoes" | "/assinatura" | "/assinatura/estado" | "/assinatura/elegibilidade" | "/assinatura/operacao", event: string, payload: unknown) {
  const secret = process.env.ACCOUNTING_TRAMITA_SECRET;
  if (!secret || secret.length < 32) throw new Error("config");
  const route = "/api/v1/integracao/contas" + path;
  const url = new URL(route, process.env.ACCOUNTING_TRAMITA_URL);
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(`${timestamp}.${event}.POST.${route}.${body}`).digest("hex");
  return fetch(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(
      path === "/prestacoes" || path === "/assinatura/estado" || path === "/assinatura/operacao" ? 60_000 : 10_000),
    headers: { "Content-Type": "application/json", "x-requested-with": "fetch", "x-integracao-id": event,
      "x-integracao-timestamp": timestamp, "x-integracao-assinatura": `sha256=${signature}` },
    body,
  });
}

export function tramitaPortalUrl(path: string) {
  try {
    const base = new URL(process.env.ACCOUNTING_TRAMITA_PORTAL_URL ?? "");
    if (!["https:", "http:"].includes(base.protocol)) return null;
    return new URL(path, base.origin).href;
  } catch {
    return null;
  }
}
