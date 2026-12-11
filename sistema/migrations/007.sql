CREATE TABLE IF NOT EXISTS entity_logos (
  entity_id INTEGER PRIMARY KEY REFERENCES entities(id),
  media_type TEXT NOT NULL CHECK (media_type IN ('image/png', 'image/jpeg', 'image/webp')),
  content BLOB NOT NULL CHECK (length(content) BETWEEN 16 AND 2097152)
);

CREATE TABLE IF NOT EXISTS municipal_authorizations (
  entity_id INTEGER NOT NULL REFERENCES entities(id),
  year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  url TEXT NOT NULL,
  updated_by INTEGER NOT NULL REFERENCES administrators(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (entity_id, year)
);
PRAGMA user_version = 7;
