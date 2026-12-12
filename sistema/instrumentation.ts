export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.ACCOUNTING_TRAMITA_URL) return;
  const { processAccountingDelivery } = await import("./lib/accounting-delivery");
  setInterval(() => {
    void processAccountingDelivery().catch(() => console.error("Entrega de prestações indisponível."));
  }, 10_000).unref();
}
