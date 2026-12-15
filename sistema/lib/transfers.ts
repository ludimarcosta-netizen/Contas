import { database } from "./database.mjs";

export type MunicipalTransfer = { entity_id: number; year: number; cents: number };
type AuthorizationDocument = { url: string; title: string | null };
export type MunicipalAuthorization = AuthorizationDocument & { entity_id: number; year: number; position: number };

export function municipalAuthorizations(entityId?: number) {
  return database().prepare(`SELECT entity_id,year,position,url,title FROM municipal_authorizations
    WHERE (? IS NULL OR entity_id = ?) ORDER BY year DESC, position`)
    .all(entityId ?? null, entityId ?? null) as MunicipalAuthorization[];
}

export function saveMunicipalAuthorization(entityId: number, year: number, documents: AuthorizationDocument[], adminId: number) {
  const db = database();
  if (!db.prepare("SELECT id FROM entities WHERE id = ?").get(entityId)) return false;

  db.exec("BEGIN IMMEDIATE");
  try {
    db.prepare("DELETE FROM municipal_authorizations WHERE entity_id = ? AND year = ?").run(entityId, year);
    const insert = db.prepare(`INSERT INTO municipal_authorizations(entity_id,year,position,url,title,updated_by)
      VALUES (?,?,?,?,?,?)`);
    documents.forEach(({ url, title }, index) => insert.run(entityId, year, index + 1, url, title, adminId));
    db.exec("COMMIT");
    return true;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function municipalTransfers(entityId?: number) {
  return database().prepare(`SELECT entity_id,year,cents FROM municipal_transfers
    WHERE (? IS NULL OR entity_id = ?) ORDER BY year DESC`)
    .all(entityId ?? null, entityId ?? null) as MunicipalTransfer[];
}

export function saveMunicipalTransfer(entityId: number, year: number, cents: number, adminId: number) {
  return database().prepare(`INSERT INTO municipal_transfers(entity_id,year,cents,updated_by)
    SELECT id,?,?,? FROM entities WHERE id = ?
    ON CONFLICT(entity_id,year) DO UPDATE SET cents = excluded.cents,
      updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`)
    .run(year, cents, adminId, entityId).changes > 0;
}
