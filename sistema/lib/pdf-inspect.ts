import { createHash } from "node:crypto";
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFObject,
  PDFRawStream,
  PDFStream,
} from "pdf-lib";

const MAX_PAGES_TO_SCAN = 20;
const MAX_TEXT_CHARS = 128 * 1024;

export type PdfInspection = {
  hash: string;
  pageCount: number;
  declaredPages: number | null;
};

export function hashBytes(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function decodePdfStream(stream: unknown): string {
  try {
    if (stream instanceof PDFRawStream) {
      return Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
    }
    if (stream instanceof PDFStream) {
      return Buffer.from(stream.getContents()).toString("latin1");
    }
  } catch {
    return "";
  }
  return "";
}

type ToUnicodeMap = Map<string, string>;

function hexToUtf16(hex: string): string {
  const clean = hex.replace(/\s+/g, "");
  if (clean.length % 2 !== 0 || !clean.length) return "";
  const buf = Buffer.from(clean, "hex");
  if (buf.length === 1) return String.fromCharCode(buf[0]!);
  if (buf.length % 2 === 0) {
    let out = "";
    for (let i = 0; i < buf.length; i += 2) {
      out += String.fromCharCode((buf[i]! << 8) | buf[i + 1]!);
    }
    return out;
  }
  return buf.toString("latin1");
}

function parseToUnicodeCMap(cmapText: string): ToUnicodeMap {
  const map: ToUnicodeMap = new Map();
  const bfcharBlocks = cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const block of bfcharBlocks) {
    const pairs = block[1]!.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g);
    for (const pair of pairs) {
      map.set(pair[1]!.toUpperCase(), hexToUtf16(pair[2]!));
    }
  }
  const bfrangeBlocks = cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const block of bfrangeBlocks) {
    const lines = block[1]!.split(/\r?\n/);
    for (const line of lines) {
      const m = line.match(/^\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*$/);
      if (!m) continue;
      const start = Number.parseInt(m[1]!, 16);
      const end = Number.parseInt(m[2]!, 16);
      let dst = Number.parseInt(m[3]!, 16);
      const hexLen = m[1]!.length;
      if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || end - start > 512) continue;
      for (let code = start; code <= end; code += 1) {
        const key = code.toString(16).toUpperCase().padStart(hexLen, "0");
        map.set(key, String.fromCharCode(dst));
        dst += 1;
      }
    }
  }
  return map;
}

function loadPageFontMaps(document: PDFDocument, resources: PDFDict | undefined): Map<string, ToUnicodeMap> {
  const result = new Map<string, ToUnicodeMap>();
  if (!resources) return result;
  const fonts = resources.lookup(PDFName.of("Font"));
  if (!(fonts instanceof PDFDict)) return result;
  for (const [nameObj, refOrDict] of fonts.entries()) {
    const fontDict = document.context.lookup(refOrDict);
    if (!(fontDict instanceof PDFDict)) continue;
    const toUnicode = fontDict.lookup(PDFName.of("ToUnicode"));
    if (!toUnicode) continue;
    const text = decodePdfStream(toUnicode);
    if (text) {
      const parsed = parseToUnicodeCMap(text);
      if (parsed.size > 0) result.set(nameObj.asString().replace(/^\//, ""), parsed);
    }
  }
  return result;
}

function decodeLiteralString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i]!;
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    i += 1;
    if (i >= raw.length) break;
    const next = raw[i]!;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\r";
    else if (next === "t") out += "\t";
    else if (next === "b") out += "\b";
    else if (next === "f") out += "\f";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next === "\r") {
      if (raw[i + 1] === "\n") i += 1;
    } else if (next === "\n") {
      // Continuação de linha escapada
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1]!)) { i += 1; oct += raw[i]!; }
      if (i + 1 < raw.length && /[0-7]/.test(raw[i + 1]!)) { i += 1; oct += raw[i]!; }
      out += String.fromCharCode(Number.parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

function decodeHexString(hexRaw: string, cmap?: ToUnicodeMap): string {
  const hex = hexRaw.replace(/\s+/g, "").toUpperCase();
  if (!hex) return "";
  if (cmap && cmap.size > 0) {
    const keyLens = new Set<number>();
    for (const k of cmap.keys()) keyLens.add(k.length);
    const orderedLens = Array.from(keyLens).sort((a, b) => b - a);
    let out = "";
    let pos = 0;
    while (pos < hex.length) {
      let matched = false;
      for (const len of orderedLens) {
        const slice = hex.slice(pos, pos + len);
        const mapped = cmap.get(slice);
        if (mapped !== undefined) {
          out += mapped;
          pos += len;
          matched = true;
          break;
        }
      }
      if (!matched) pos += 2;
    }
    if (out) return out;
  }
  if (hex.startsWith("FEFF") && hex.length > 4) {
    return hexToUtf16(hex.slice(4));
  }
  const buf = Buffer.from(hex.length % 2 === 0 ? hex : `${hex}0`, "hex");
  return buf.toString("latin1");
}

function extractTextFromContentStream(content: string, fontMaps: Map<string, ToUnicodeMap>): string {
  const chunks: string[] = [];
  let currentFont = "";
  let i = 0;
  const len = content.length;

  while (i < len) {
    const ch = content[i]!;
    if (ch === "%") {
      while (i < len && content[i] !== "\n" && content[i] !== "\r") i += 1;
      continue;
    }
    if (ch === "/" && /[A-Za-z0-9._-]/.test(content[i + 1] ?? "")) {
      const m = content.slice(i).match(/^\/([A-Za-z0-9._-]+)\s+[+-]?(?:\d+\.?\d*|\.\d+)\s+Tf\b/);
      if (m) {
        currentFont = m[1]!;
        i += m[0].length;
        continue;
      }
    }
    if (ch === "(") {
      let depth = 1;
      const start = i + 1;
      i += 1;
      while (i < len && depth > 0) {
        const c = content[i]!;
        if (c === "\\") {
          i += 2;
          continue;
        }
        if (c === "(") depth += 1;
        else if (c === ")") depth -= 1;
        i += 1;
      }
      const literal = content.slice(start, Math.max(start, i - 1));
      chunks.push(decodeLiteralString(literal));
      continue;
    }
    if (ch === "<" && content[i + 1] !== "<") {
      const end = content.indexOf(">", i + 1);
      if (end !== -1) {
        const hex = content.slice(i + 1, end);
        chunks.push(decodeHexString(hex, fontMaps.get(currentFont)));
        i = end + 1;
        continue;
      }
    }
    if (ch === "T" && (content[i + 1] === "*" || content[i + 1] === "d" || content[i + 1] === "D")) {
      const prev = content[i - 1] ?? " ";
      const next = content[i + 2] ?? " ";
      if (/[\s\]\)>]/.test(prev) && /[\s(\[<]/.test(next)) {
        chunks.push(" ");
      }
    }
    if ((ch === "T" && (content[i + 1] === "j" || content[i + 1] === "J")) || ch === "'" || ch === "\"") {
      chunks.push(" ");
    }
    i += 1;
  }

  return chunks.join("").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, " ");
}

function collectStreamStrings(document: PDFDocument, entry: PDFObject | undefined, out: string[]) {
  if (!entry) return;
  const resolved = document.context.lookup(entry);
  if (resolved instanceof PDFArray) {
    for (let i = 0; i < resolved.size(); i += 1) {
      collectStreamStrings(document, resolved.get(i), out);
    }
    return;
  }
  const decoded = decodePdfStream(resolved);
  if (decoded) out.push(decoded);
}

export function extractPdfText(document: PDFDocument): string {
  const pages = document.getPages();
  const limit = Math.min(pages.length, MAX_PAGES_TO_SCAN);
  const parts: string[] = [];
  let totalChars = 0;

  for (let i = 0; i < limit && totalChars < MAX_TEXT_CHARS; i += 1) {
    const page = pages[i]!;
    const resources = page.node.Resources();
    const fontMaps = loadPageFontMaps(document, resources);
    const streams: string[] = [];
    collectStreamStrings(document, page.node.Contents(), streams);

    if (resources) {
      const xObjects = resources.lookup(PDFName.of("XObject"));
      if (xObjects instanceof PDFDict) {
        for (const [, ref] of xObjects.entries()) {
          const obj = document.context.lookup(ref);
          if (obj instanceof PDFRawStream || obj instanceof PDFStream) {
            const subtype = obj.dict.lookup(PDFName.of("Subtype"));
            if (subtype === PDFName.of("Form")) {
              const formResources = obj.dict.lookup(PDFName.of("Resources"));
              if (formResources instanceof PDFDict) {
                for (const [k, v] of loadPageFontMaps(document, formResources)) {
                  if (!fontMaps.has(k)) fontMaps.set(k, v);
                }
              }
              const decoded = decodePdfStream(obj);
              if (decoded) streams.push(decoded);
            }
          }
        }
      }
    }

    for (const stream of streams) {
      const text = extractTextFromContentStream(stream, fontMaps);
      if (text) {
        parts.push(text);
        totalChars += text.length;
        if (totalChars >= MAX_TEXT_CHARS) break;
      }
    }
  }

  return parts.join("\n").slice(0, MAX_TEXT_CHARS);
}

export function detectDeclaredPages(text: string, actualPages: number): number | null {
  if (actualPages <= 0) return null;
  const normalized = text.normalize("NFC").replace(/\s+/g, " ");
  const pattern = /(?:folha|p[aá]g(?:ina)?\.?|fls?\.?)\s*(?:n[º°.:]?\s*)?(\d{1,3})\s*(?:de|\/)\s*(\d{1,3})/gi;
  let maxDeclared: number | null = null;
  for (const match of normalized.matchAll(pattern)) {
    const current = Number(match[1]);
    const total = Number(match[2]);
    if (current >= 1 && total >= current && total <= 200 && total > actualPages) {
      if (maxDeclared === null || total > maxDeclared) {
        maxDeclared = total;
      }
    }
  }
  return maxDeclared;
}

export async function inspectPdf(bytes: Uint8Array): Promise<PdfInspection> {
  const hash = hashBytes(bytes);
  try {
    const document = await PDFDocument.load(bytes, { ignoreEncryption: true, throwOnInvalidObject: false });
    const pageCount = document.getPageCount();
    const text = extractPdfText(document);
    const declaredPages = detectDeclaredPages(text, pageCount);
    return { hash, pageCount, declaredPages };
  } catch {
    return { hash, pageCount: 0, declaredPages: null };
  }
}
