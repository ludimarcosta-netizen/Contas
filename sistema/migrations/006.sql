CREATE TABLE IF NOT EXISTS municipal_transfers (
  entity_id INTEGER NOT NULL REFERENCES entities(id),
  year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  cents INTEGER NOT NULL CHECK (cents >= 0),
  updated_by INTEGER NOT NULL REFERENCES administrators(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (entity_id, year)
);
PRAGMA user_version = 6;
