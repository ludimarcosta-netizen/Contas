CREATE TABLE IF NOT EXISTS administrative_imports (
  expense_id INTEGER PRIMARY KEY REFERENCES expenses(id),
  administrator_id INTEGER NOT NULL REFERENCES administrators(id),
  source_file TEXT NOT NULL,
  source_pages TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
PRAGMA user_version = 3;
