CREATE TABLE IF NOT EXISTS accounting_years (
  entity_id INTEGER NOT NULL REFERENCES entities(id),
  year INTEGER NOT NULL CHECK(year BETWEEN 1900 AND 2100),
  opened_by INTEGER NOT NULL REFERENCES users(id),
  opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT,
  PRIMARY KEY(entity_id, year)
);
CREATE TABLE IF NOT EXISTS accounting_reports (
  id INTEGER PRIMARY KEY,
  entity_id INTEGER NOT NULL,
  year INTEGER NOT NULL,
  month INTEGER NOT NULL CHECK(month BETWEEN 1 AND 12),
  object TEXT NOT NULL,
  agreement TEXT NOT NULL,
  event_id TEXT NOT NULL UNIQUE,
  opened_by INTEGER NOT NULL REFERENCES users(id),
  opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  closed_by INTEGER REFERENCES users(id),
  closed_at TEXT,
  tramita_account TEXT,
  payload TEXT,
  supporting_pdf BLOB,
  letter BLOB,
  archive BLOB,
  protocol TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  retry_at INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  UNIQUE(entity_id, year, month),
  FOREIGN KEY(entity_id, year) REFERENCES accounting_years(entity_id, year)
);
CREATE TABLE IF NOT EXISTS accounting_receipts (
  expense_id INTEGER PRIMARY KEY REFERENCES expenses(id),
  pdf BLOB NOT NULL,
  uploaded_by INTEGER NOT NULL REFERENCES users(id),
  uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS tramita_accounts (
  entity_id INTEGER PRIMARY KEY REFERENCES entities(id),
  account_id TEXT NOT NULL UNIQUE,
  updated_by INTEGER NOT NULL REFERENCES administrators(id)
);
CREATE TRIGGER IF NOT EXISTS accounting_expenses_insert BEFORE INSERT ON expenses
WHEN EXISTS (SELECT 1 FROM accounting_years y WHERE y.entity_id = NEW.entity_id AND y.year = NEW.year AND y.closed_at IS NOT NULL)
  OR EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = NEW.entity_id AND r.year = NEW.year AND r.month = NEW.month AND r.closed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'ACCOUNTING_CLOSED'); END;
CREATE TRIGGER IF NOT EXISTS accounting_expenses_update BEFORE UPDATE ON expenses
WHEN EXISTS (SELECT 1 FROM accounting_years y WHERE y.entity_id = OLD.entity_id AND y.year = OLD.year AND y.closed_at IS NOT NULL)
  OR EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = OLD.entity_id AND r.year = OLD.year AND r.month = OLD.month AND r.closed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'ACCOUNTING_CLOSED'); END;
PRAGMA user_version = 10;
