export function resetMailConfigured() {
  return Boolean(process.env.MS_GRAPH_TENANT_ID && process.env.MS_GRAPH_CLIENT_ID
    && process.env.MS_GRAPH_CLIENT_SECRET && process.env.MS_GRAPH_REMETENTE);
}

export async function sendResetCode(email: string, code: string) {
  const { MS_GRAPH_TENANT_ID, MS_GRAPH_CLIENT_ID, MS_GRAPH_CLIENT_SECRET, MS_GRAPH_REMETENTE } = process.env;
  if (!MS_GRAPH_TENANT_ID || !MS_GRAPH_CLIENT_ID || !MS_GRAPH_CLIENT_SECRET || !MS_GRAPH_REMETENTE) {
    throw new Error("Remetente de recuperação indisponível.");
  }
  const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(MS_GRAPH_TENANT_ID)}/oauth2/v2.0/token`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    body: new URLSearchParams({
      grant_type: "client_credentials", scope: "https://graph.microsoft.com/.default",
      client_id: MS_GRAPH_CLIENT_ID, client_secret: MS_GRAPH_CLIENT_SECRET,
    }),
  });
  if (!tokenResponse.ok) throw new Error("Não foi possível autenticar o remetente.");
  const token = (await tokenResponse.json()).access_token;
  if (typeof token !== "string" || !token) throw new Error("Resposta inválida do serviço de e-mail.");
  const response = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(MS_GRAPH_REMETENTE)}/sendMail`, {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message: {
      subject: "Código para redefinir a senha do Contas",
      body: { contentType: "Text", content: `Seu código é ${code}. Ele vale por 15 minutos. Se você não pediu a redefinição, ignore este e-mail.` },
      toRecipients: [{ emailAddress: { address: email } }],
    }, saveToSentItems: false }),
  });
  if (response.status !== 202) throw new Error("O serviço de e-mail recusou a mensagem.");
}
