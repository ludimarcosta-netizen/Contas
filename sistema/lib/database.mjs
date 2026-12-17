import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

let connection;

export const normalize = value => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export function database() {
  if (connection) return connection;

  const path = resolve(/*turbopackIgnore: true*/ process.env.DATA_FILE || "../database/portal.sqlite");
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  try {
    // WAL: leitores do portal nao esperam gravacoes (cargas, importacoes, fila). A conexao e sincrona,
    // entao uma espera por lock congela todas as requisicoes do processo.
    db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA journal_size_limit = 134217728; PRAGMA foreign_keys = ON");
    db.function("normalize_search", { deterministic: true }, normalize);
    if (db.prepare("PRAGMA user_version").get().user_version < 25) {
      db.exec("BEGIN IMMEDIATE");
      for (const [version, migration] of [[1, "001.sql"], [2, "002.sql"], [3, "003.sql"], [4, "004.sql"], [5, "005.sql"], [6, "006.sql"], [7, "007.sql"], [9, "009.sql"], [10, "010.sql"], [11, "011.sql"], [12, "012.sql"], [13, "013.sql"], [14, "014.sql"], [15, "015.sql"], [16, "016.sql"], [17, "017.sql"], [18, "018.sql"], [19, "019.sql"], [20, "020.sql"], [21, "021.sql"], [22, "022.sql"], [23, "023.sql"], [24, "024.sql"], [25, "025.sql"]]) {
        if (db.prepare("PRAGMA user_version").get().user_version < version) {
          db.exec(readFileSync(resolve("migrations", migration), "utf8"));
        }
      }
      db.exec("COMMIT");
    }
    connection = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
