import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { database } from "./database.mjs";
import { transaction } from "./expenses";
import { hashPassword, verifyPassword } from "./password.mjs";

const cookieName = "portal_session";
const duration = 8 * 60 * 60;
const fallbackHash = hashPassword(randomBytes(24).toString("hex"));
const digest = (token: string) => createHash("sha256").update(token).digest("hex");

type Account = { role: "entity"; id: number; entity_id: number; name: string; password_pending: number } | { role: "admin"; id: number };

export async function account(includePending = false) {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return undefined;
  const hashed = digest(token);
  return database().prepare(`SELECT 'entity' AS role, u.id, u.entity_id, e.name, u.password_pending FROM sessions s
    JOIN users u ON u.id = s.user_id JOIN entities e ON e.id = u.entity_id
    WHERE s.token = ? AND s.expires > unixepoch() AND u.active = 1 AND (? OR u.password_pending = 0)
    UNION ALL
    SELECT 'admin', user_id, NULL, NULL, 0 FROM admin_sessions WHERE token = ? AND expires > unixepoch()`)
    .get(hashed, Number(includePending), hashed) as Account | undefined;
}

export async function requireAccount() {
  const user = await account(true);
  if (!user) redirect("/entrar");
  if (user.role === "admin") redirect("/admin");
  if (user.password_pending) redirect("/alterar-senha");
  return user;
}

export async function requireAdmin() {
  const user = await account(true);
  if (!user) redirect("/entrar");
  if (user.role !== "admin") redirect("/painel");
  return user;
}

export async function signIn(email: string, password: string) {
  const db = database();
  db.prepare("DELETE FROM login_attempts WHERE expires <= unixepoch()").run();
  const key = digest(email);
  const increment = db.prepare(`INSERT INTO login_attempts VALUES (?, 1, unixepoch() + 300)
    ON CONFLICT(key) DO UPDATE SET count = count + 1 WHERE count < ?
    RETURNING count`);
  if (!increment.get("global", 120) || !increment.get(key, 10)) return false;
  const user = db.prepare(`SELECT id, password, 'entity' AS role, password_pending FROM users WHERE email = ? AND active = 1
    UNION ALL SELECT id, password, 'admin', 0 FROM administrators WHERE email = ?`).get(email, email) as
    { id: number; password: string; role: Account["role"]; password_pending: number } | undefined;
  if (!verifyPassword(password, user?.password ?? fallbackHash) || !user) return false;

  await signOut();
  const token = randomBytes(32).toString("hex");
  const sessions = user.role === "admin" ? "admin_sessions" : "sessions";
  db.prepare(`DELETE FROM ${sessions} WHERE expires <= unixepoch()`).run();
  const accounts = user.role === "admin" ? "administrators" : "users";
  const active = user.role === "entity" ? "AND active = 1" : "";
  const session = db.prepare(`INSERT INTO ${sessions}
    SELECT ?, id, unixepoch() + ? FROM ${accounts} WHERE id = ? AND password = ? ${active}`)
    .run(digest(token), duration, user.id, user.password);
  if (!session.changes) return false;
  db.prepare("DELETE FROM login_attempts WHERE key = ?").run(key);
  (await cookies()).set(cookieName, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.COOKIE_SECURE !== "false" && process.env.NODE_ENV === "production",
    path: "/", maxAge: duration,
  });
  return user.password_pending ? "temporary" : user.role;
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) {
    const hashed = digest(token);
    database().prepare("DELETE FROM sessions WHERE token = ?").run(hashed);
    database().prepare("DELETE FROM admin_sessions WHERE token = ?").run(hashed);
  }
  jar.delete(cookieName);
}

export async function replaceTemporaryPassword(password: string) {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return false;
  const changed = transaction(() => {
    const db = database();
    const user = db.prepare(`SELECT u.id, u.password FROM users u JOIN sessions s ON s.user_id = u.id
      WHERE s.token = ? AND s.expires > unixepoch() AND u.active = 1 AND u.password_pending = 1`)
      .get(digest(token)) as { id: number; password: string } | undefined;
    if (!user || verifyPassword(password, user.password)) return false;
    db.prepare("UPDATE users SET password = ?, password_pending = 0 WHERE id = ?").run(hashPassword(password), user.id);
    db.prepare("DELETE FROM sessions WHERE user_id = ?").run(user.id);
    return true;
  });
  if (changed) await signOut();
  return changed;
}
