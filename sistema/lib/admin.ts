import { randomBytes } from "node:crypto";
import { database } from "./database.mjs";
import { hashPassword } from "./password.mjs";

export function registerEntity(name: string) {
  return database().prepare("INSERT INTO entities(name) VALUES (?) ON CONFLICT(name) DO NOTHING").run(name).changes > 0;
}

export function renameEntity(id: number, name: string) {
  return database().prepare(`UPDATE entities SET name = ? WHERE id = ?
    AND NOT EXISTS (SELECT 1 FROM entities WHERE name = ? AND id <> ?)`)
    .run(name, id, name, id).changes > 0;
}

export function registerMember(entityId: number, name: string, email: string) {
  const password = randomBytes(18).toString("base64url");
  const result = database().prepare(`INSERT INTO users(entity_id,name,email,password)
    SELECT id, ?, ?, ? FROM entities WHERE id = ?
      AND NOT EXISTS (SELECT 1 FROM administrators WHERE email = ?)
    ON CONFLICT(email) DO NOTHING`).run(name, email, hashPassword(password), entityId, email);
  return result.changes ? password : undefined;
}

export function listMembers() {
  return database().prepare(`SELECT u.id, u.name, u.email, u.entity_id FROM users u
    JOIN entities e ON e.id = u.entity_id ORDER BY e.name, u.email`).all() as
    { id: number; name: string | null; email: string; entity_id: number }[];
}
