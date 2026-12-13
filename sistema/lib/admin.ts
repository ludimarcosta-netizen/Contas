import { randomBytes } from "node:crypto";
import { transaction } from "./expenses";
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

type Member = { id: number; name: string | null; email: string; position: string | null; entity_id: number; has_signer: number };

function insertMember(entityId: number, name: string, email: string, hash: string, position: string | null, signer: string | null) {
  return database().prepare(`INSERT INTO users(entity_id,name,email,password,password_pending,position,tramita_signer_id)
    SELECT id, ?, ?, ?, 1, ?, ? FROM entities WHERE id = ?
      AND NOT EXISTS (SELECT 1 FROM administrators WHERE email = ?)
    ON CONFLICT(email) DO NOTHING RETURNING id`).get(name, email, hash, position, signer, entityId, email) as { id: number } | undefined;
}

function recordAccess(admin: number, member: number, action: string, successor: number | null = null) {
  database().prepare("INSERT INTO member_access_audit(admin_id,member_id,action,successor_id) VALUES (?,?,?,?)")
    .run(admin, member, action, successor);
}

function revokeSessions(id: number) {
  database().prepare("DELETE FROM sessions WHERE user_id = ?").run(id);
}

export function registerMember(entityId: number, name: string, email: string, admin: number, position: string | null, signer: string | null) {
  const password = randomBytes(18).toString("base64url");
  const hash = hashPassword(password);
  return transaction(() => {
    const member = insertMember(entityId, name, email, hash, position, signer);
    if (!member) return;
    recordAccess(admin, member.id, "create");
    return password;
  });
}

export function changeMember(entity: number, id: number, name: string, email: string, admin: number, position: string | null, signer?: string | null) {
  return transaction(() => {
    const db = database();
    const member = db.prepare("SELECT email FROM users WHERE id = ? AND entity_id = ? AND active = 1")
      .get(id, entity) as { email: string } | undefined;
    if (!member) return { error: "O responsável não está mais vinculado à entidade." };
    if (member.email === email) {
      db.prepare(`UPDATE users SET name = ?, position = ?,
        tramita_signer_id = CASE WHEN ? THEN ? ELSE tramita_signer_id END WHERE id = ?`)
        .run(name, position, Number(signer !== undefined), signer ?? null, id);
      recordAccess(admin, id, "rename");
      return { message: "Dados do responsável atualizados." };
    }

    const password = randomBytes(18).toString("base64url");
    const hash = hashPassword(password);
    const successor = insertMember(entity, name, email, hash, position, signer ?? null) ??
      db.prepare(`UPDATE users SET active = 1, name = ?, password = ?, password_pending = 1, position = ?, tramita_signer_id = ?
        WHERE email = ? AND entity_id = ? AND active = 0 RETURNING id`).get(name, hash, position, signer ?? null, email, entity) as { id: number } | undefined;
    if (!successor) return { error: "O e-mail já está em uso em outra conta." };

    db.prepare("UPDATE users SET active = 0 WHERE id = ?").run(id);
    revokeSessions(id);
    recordAccess(admin, id, "replace", successor.id);
    return { message: "Responsável substituído.", password };
  });
}

export function resetMemberPassword(entity: number, id: number, admin: number) {
  const password = randomBytes(18).toString("base64url");
  const hash = hashPassword(password);
  return transaction(() => {
    const changed = database().prepare(`UPDATE users SET password = ?, password_pending = 1
      WHERE id = ? AND entity_id = ? AND active = 1`).run(hash, id, entity).changes;
    if (!changed) return;
    revokeSessions(id);
    recordAccess(admin, id, "reset");
    return password;
  });
}

export function listMembers() {
  return database().prepare(`SELECT u.id, u.name, u.email, u.position, u.entity_id, u.tramita_signer_id IS NOT NULL AS has_signer FROM users u
    JOIN entities e ON e.id = u.entity_id WHERE u.active = 1 ORDER BY e.name, u.email`).all() as Member[];
}
