import { database } from "./database.mjs";

export type MunicipalTransfer = { entity_id: number; year: number; cents: number };
export type MunicipalAuthorization = { entity_id: number; year: number; url: string; title: string | null };

export function municipalAuthorizations(entityId?: number) {
  return database().prepare(`SELECT entity_id,year,url,title FROM municipal_authorizations
    WHERE (? IS NULL OR entity_id = ?) ORDER BY year DESC`)
    .all(entityId ?? null, entityId ?? null) as MunicipalAuthorization[];
}

export function saveMunicipalAuthorization(entityId: number, year: number, url: string, title: string | null, adminId: number) {
  return database().prepare(`INSERT INTO municipal_authorizations(entity_id,year,url,title,updated_by)
    SELECT id,?,?,?,? FROM entities WHERE id = ?
    ON CONFLICT(entity_id,year) DO UPDATE SET url = excluded.url, title = excluded.title,
      updated_by = excluded.updated_by, updated_at = CURRENT_TIMESTAMP`)
    .run(year, url, title, adminId, entityId).changes > 0;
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
