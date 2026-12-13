CREATE TABLE password_resets (
  email_key TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL,
  password_fingerprint TEXT NOT NULL,
  expires INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts BETWEEN 0 AND 5),
  resend_at INTEGER NOT NULL
);
CREATE TABLE password_reset_limits (
  key TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires INTEGER NOT NULL
);
PRAGMA user_version = 22;
