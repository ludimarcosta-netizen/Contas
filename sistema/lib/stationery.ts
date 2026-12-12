import { database } from "./database.mjs";

export type Stationery = { header: string; footer: string };

export function entityStationery(id: number): Stationery | null {
  const row = database().prepare("SELECT header, footer FROM entity_stationery WHERE entity_id = ?")
    .get(id) as Stationery | undefined;
  return row ? { header: row.header, footer: row.footer } : null;
}
