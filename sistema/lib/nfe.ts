import { z } from "zod";

const namespace = "http://www.portalfiscal.inf.br/nfe";
const invoiceData = z.object({
  creditor: z.string().min(2).max(160),
  invoice: z.string().regex(/^\d{1,9}$/),
  issued: z.iso.date(),
  total: z.string().regex(/^\d{1,13}\.\d{2}$/),
});

export type ImportedInvoice = z.infer<typeof invoiceData>;

function child(parent: Element | undefined, name: string) {
  return Array.from(parent?.children ?? []).find(node => node.namespaceURI === namespace && node.localName === name);
}

function value(parent: Element | undefined, name: string) {
  return child(parent, name)?.textContent?.trim() ?? "";
}

export function parseNfe(xml: string): ImportedInvoice {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error("O XML contém uma declaração não permitida.");
  const document = new DOMParser().parseFromString(xml, "application/xml");
  if (document.getElementsByTagNameNS("*", "parsererror").length) {
    throw new Error("O arquivo contém XML inválido.");
  }

  const root = document.documentElement;
  const nfe = root.localName === "nfeProc" ? child(root, "NFe") : root;
  const info = nfe?.namespaceURI === namespace && nfe.localName === "NFe" ? child(nfe, "infNFe") : undefined;
  const identification = child(info, "ide");
  if (!info || value(identification, "mod") !== "55") {
    throw new Error("Selecione o XML completo de uma NF-e modelo 55.");
  }

  const result = invoiceData.safeParse({
    creditor: value(child(info, "emit"), "xNome"),
    invoice: value(identification, "nNF"),
    issued: (value(identification, "dhEmi") || value(identification, "dEmi")).slice(0, 10),
    total: value(child(child(info, "total"), "ICMSTot"), "vNF"),
  });
  if (!result.success) throw new Error("O XML não contém emitente, número, emissão e total válidos.");
  return result.data;
}
