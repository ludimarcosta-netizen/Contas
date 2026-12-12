import { createHmac } from "node:crypto";

export function tramitaRequest(path: "/conta" | "/prestacoes", event: string, payload: unknown) {
  const secret = process.env.ACCOUNTING_TRAMITA_SECRET;
  if (!secret || secret.length < 32) throw new Error("config");
  const route = "/api/v1/integracao/contas" + path;
  const url = new URL(route, process.env.ACCOUNTING_TRAMITA_URL);
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", secret).update(`${timestamp}.${event}.POST.${route}.${body}`).digest("hex");
  return fetch(url, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(path === "/conta" ? 10_000 : 60_000),
    headers: { "Content-Type": "application/json", "x-requested-with": "fetch", "x-integracao-id": event,
      "x-integracao-timestamp": timestamp, "x-integracao-assinatura": `sha256=${signature}` },
    body,
  });
}
