CREATE TABLE IF NOT EXISTS administrators (
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES administrators(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE TRIGGER IF NOT EXISTS users_unique_login BEFORE INSERT ON users
WHEN EXISTS (SELECT 1 FROM administrators WHERE email = NEW.email)
BEGIN
  SELECT RAISE(ABORT, 'duplicate login');
END;
CREATE TRIGGER IF NOT EXISTS administrators_unique_login BEFORE INSERT ON administrators
WHEN EXISTS (SELECT 1 FROM users WHERE email = NEW.email)
BEGIN
  SELECT RAISE(ABORT, 'duplicate login');
END;
ALTER TABLE users ADD COLUMN name TEXT;
PRAGMA user_version = 2;
