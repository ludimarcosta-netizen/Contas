import { randomUUID } from "node:crypto";
import { database } from "./database.mjs";

const maxLogoBytes = 2 * 1024 * 1024;
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export async function readLogo(file: FormDataEntryValue | null) {
  if (!(file instanceof File) || file.size < 16 || file.size > maxLogoBytes) return;
  const content = Buffer.from(await file.arrayBuffer());
  if (content.subarray(0, 8).equals(pngSignature) && content.toString("ascii", 12, 16) === "IHDR") {
    return { content, mediaType: "image/png" };
  }
  if (content[0] === 255 && content[1] === 216 && content[2] === 255 && content.readUInt16BE(content.length - 2) === 0xffd9) {
    return { content, mediaType: "image/jpeg" };
  }
  if (content.toString("ascii", 0, 4) === "RIFF" && content.toString("ascii", 8, 12) === "WEBP"
    && content.readUInt32LE(4) + 8 === content.length) {
    return { content, mediaType: "image/webp" };
  }
}

export function saveLogo(entityId: number, logo: NonNullable<Awaited<ReturnType<typeof readLogo>>>) {
  const revision = randomUUID();
  const changed = database().prepare(`INSERT INTO entity_logos(entity_id,media_type,content,revision)
    SELECT id,?,?,? FROM entities WHERE id = ?
    ON CONFLICT(entity_id) DO UPDATE SET media_type = excluded.media_type,
      content = excluded.content, revision = excluded.revision`)
    .run(logo.mediaType, logo.content, revision, entityId).changes;
  if (changed) return revision;
}

export function entityLogo(entityId: number) {
  return database().prepare("SELECT media_type,content,revision FROM entity_logos WHERE entity_id = ?").get(entityId) as
    { media_type: string; content: Uint8Array; revision: string } | undefined;
}

export function entityLogoRevision(entityId: number) {
  return (database().prepare("SELECT revision FROM entity_logos WHERE entity_id = ?").get(entityId) as
    { revision: string } | undefined)?.revision;
}