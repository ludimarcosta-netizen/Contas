// Mesmo protocolo do Assinador Serpro usado no portal do Tramita.
const SERVIDORES = ['wss://assinador-desktop.serpro.gov.br:65166/signer/', 'wss://127.0.0.1:65156/signer/'];

export class AssinadorIndisponivel extends Error {
  constructor() {
    super('Assinador Serpro não encontrado. Abra o Assinador no computador e autorize o navegador.');
  }
}

export class AssinaturaCancelada extends Error {
  constructor() {
    super('Assinatura cancelada no Assinador Serpro');
  }
}

/** Abre a conexão com o Assinador: servidor novo primeiro, depois o legado; `null` se nenhum aceitar. */
async function abrirAssinador(limiteMs: number): Promise<WebSocket | null> {
  for (const url of SERVIDORES) {
    const ws = await new Promise<WebSocket | null>((resolve) => {
      let tentativa: WebSocket;
      try {
        tentativa = new WebSocket(url);
      } catch {
        resolve(null);
        return;
      }
      const fim = (ok: boolean) => {
        clearTimeout(prazo);
        tentativa.onopen = tentativa.onerror = tentativa.onclose = null;
        if (!ok) tentativa.close();
        resolve(ok ? tentativa : null);
      };
      const prazo = setTimeout(() => fim(false), limiteMs);
      tentativa.onopen = () => fim(true);
      tentativa.onerror = () => fim(false);
      tentativa.onclose = () => fim(false);
    });
    if (ws) return ws;
  }
  return null;
}

interface RespostaAssinador {
  requestId?: number | string;
  error?: string | null;
  actionCanceled?: boolean;
  signature?: string;
}

/** Assina o hash SHA-256 (base64) e devolve a CAdES destacada (.p7s em base64). */
export async function assinarHashSerpro(hashBase64: string, limiteMs = 180_000): Promise<string> {
  const ws = await abrirAssinador(5000);
  if (!ws) throw new AssinadorIndisponivel();
  return new Promise((resolve, reject) => {
    const requestId = Date.now();
    let concluido = false;
    const finalizar = (erro: Error | null, assinatura?: string) => {
      if (concluido) return;
      concluido = true;
      clearTimeout(prazo);
      ws.close();
      if (erro) reject(erro);
      else resolve(assinatura!);
    };
    const prazo = setTimeout(() => finalizar(new Error('O Assinador Serpro não respondeu a tempo')), limiteMs);
    ws.onerror = () => finalizar(new AssinadorIndisponivel());
    ws.onclose = () => finalizar(new AssinadorIndisponivel());
    ws.onmessage = (ev: MessageEvent<string>) => {
      let r: RespostaAssinador;
      try {
        r = JSON.parse(ev.data) as RespostaAssinador;
      } catch {
        return;
      }
      if (r.requestId !== undefined && String(r.requestId) !== String(requestId)) return;
      if (r.error !== undefined) finalizar(new Error(r.error || 'Erro no Assinador Serpro'));
      else if (r.actionCanceled) finalizar(new AssinaturaCancelada());
      else if (r.signature) finalizar(null, r.signature);
    };
    ws.send(
      JSON.stringify({
        command: 'sign',
        type: 'hash',
        inputData: hashBase64,
        outputDataType: 'base64',
        attached: false,
        requestId,
      }),
    );
  });
}
