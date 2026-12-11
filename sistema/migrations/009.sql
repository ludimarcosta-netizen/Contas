ALTER TABLE users ADD COLUMN password_pending INTEGER NOT NULL DEFAULT 0 CHECK(password_pending IN (0,1));
ALTER TABLE users ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1));
CREATE TABLE member_access_audit (
  id INTEGER PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES administrators(id),
  member_id INTEGER NOT NULL REFERENCES users(id),
  successor_id INTEGER REFERENCES users(id),
  action TEXT NOT NULL CHECK(action IN ('create','rename','replace','reset')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
PRAGMA user_version = 9;
