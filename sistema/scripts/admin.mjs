import { randomBytes } from "node:crypto";
import { database } from "../lib/database.mjs";
import { hashPassword } from "../lib/password.mjs";

const email = process.argv[2]?.trim().toLowerCase();
if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error("Uso: npm run admin -- administrador@example.org");
  process.exit(1);
}

const password = randomBytes(18).toString("base64url");
const result = database().prepare(`INSERT INTO administrators(email,password)
  SELECT ?, ? WHERE NOT EXISTS (SELECT 1 FROM users WHERE email = ?)
  ON CONFLICT(email) DO NOTHING`).run(email, hashPassword(password), email);
if (!result.changes) {
  console.error("Já existe uma conta com esse e-mail.");
  process.exit(1);
}
console.log("Senha inicial do administrador, exibida apenas neste terminal: " + password);
