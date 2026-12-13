import { createHash, createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { database } from "./database.mjs";
import { transaction } from "./expenses";
import { hashPassword } from "./password.mjs";
import { resetMailConfigured, sendResetCode } from "./reset-mail";

const digest = (email: string) => createHash("sha256").update(email).digest("hex");
const codeDigest = (email: string, code: string) => createHmac("sha256", process.env.PASSWORD_RESET_SECRET!)
  .update(JSON.stringify([email, code])).digest("hex");

function resetAccount(email: string) {
  return database().prepare(`SELECT id, 'entity' AS role, password FROM users WHERE email = ? AND active = 1
    UNION ALL SELECT id, 'admin', password FROM administrators WHERE email = ?`).get(email, email) as
    { id: number; role: "entity" | "admin"; password: string } | undefined;
}

export function passwordResetEnabled() {
  return (process.env.PASSWORD_RESET_SECRET?.length ?? 0) >= 32 && resetMailConfigured();
}

export async function requestPasswordReset(email: string) {
  if (!passwordResetEnabled()) return;
  const db = database();
  const key = digest(email);
  const code = String(randomInt(100_000_000)).padStart(8, "0");
  const hashed = codeDigest(email, code);
  const accepted = transaction(() => {
    db.prepare("DELETE FROM password_resets WHERE expires <= unixepoch()").run();
    db.prepare("DELETE FROM password_reset_limits WHERE expires <= unixepoch()").run();
    const limit = db.prepare(`INSERT INTO password_reset_limits VALUES (?,1,unixepoch()+?)
      ON CONFLICT(key) DO UPDATE SET attempts=attempts+1 WHERE attempts < ? RETURNING attempts`);
    if (!limit.get("all", 3600, 100) || !limit.get(key, 900, 3)) return false;
    const account = resetAccount(email);
    if (!account) return false;
    return Boolean(db.prepare(`INSERT INTO password_resets VALUES (?,?,?,unixepoch()+900,5,unixepoch()+60)
      ON CONFLICT(email_key) DO UPDATE SET code_hash=excluded.code_hash, password_fingerprint=excluded.password_fingerprint,
      expires=excluded.expires, attempts=excluded.attempts, resend_at=excluded.resend_at
      WHERE password_resets.resend_at <= unixepoch()`).run(key, hashed, digest(account.password)).changes);
  });
  if (!accepted) return;
  try {
    await sendResetCode(email, code);
  } catch {
    db.prepare("DELETE FROM password_resets WHERE email_key=? AND code_hash=?").run(key, hashed);
    console.error("[password-reset] falha no envio do código");
  }
}

export function confirmPasswordReset(email: string, code: string, password: string) {
  if (!passwordResetEnabled()) return false;
  return transaction(() => {
    const db = database();
    const key = digest(email);
    const challenge = db.prepare(`UPDATE password_resets SET attempts=attempts-1
      WHERE email_key=? AND expires > unixepoch() AND attempts > 0 RETURNING code_hash,password_fingerprint`).get(key);
    if (!challenge || !timingSafeEqual(Buffer.from(String(challenge.code_hash), "hex"), Buffer.from(codeDigest(email, code), "hex"))) return false;
    db.prepare("DELETE FROM password_resets WHERE email_key=?").run(key);
    const account = resetAccount(email);
    if (!account || digest(account.password) !== challenge.password_fingerprint) return false;
    const hash = hashPassword(password);
    if (account.role === "admin") {
      db.prepare("UPDATE administrators SET password=? WHERE id=?").run(hash, account.id);
      db.prepare("DELETE FROM admin_sessions WHERE user_id=?").run(account.id);
    } else {
      db.prepare("UPDATE users SET password=?,password_pending=0 WHERE id=?").run(hash, account.id);
      db.prepare("DELETE FROM sessions WHERE user_id=?").run(account.id);
    }
    return true;
  });
}
