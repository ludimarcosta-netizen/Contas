import { database } from "../lib/database.mjs";
import { hashPassword } from "../lib/password.mjs";
import { randomBytes } from "node:crypto";

const [name, email] = process.argv.slice(2).map(value => value.trim());
if (!name || name.length > 160 || !email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
  console.error('Uso: npm run conta -- "Nome da entidade" email@entidade.org.br');
  process.exit(1);
}
const db = database();
const password = randomBytes(18).toString("base64url");
db.exec("BEGIN IMMEDIATE");
try {
  db.prepare("INSERT INTO entities(name) VALUES (?) ON CONFLICT(name) DO NOTHING").run(name);
  db.prepare("INSERT INTO users(entity_id,email,password,password_pending) SELECT id,?,?,1 FROM entities WHERE name=?")
    .run(email.toLowerCase(), hashPassword(password), name);
  db.exec("COMMIT");
} catch {
  db.exec("ROLLBACK");
  console.error("Não foi possível criar a conta. Verifique se o e-mail já está cadastrado.");
  process.exit(1);
}
console.log("Senha inicial, exibida apenas agora no terminal do operador: " + password);
