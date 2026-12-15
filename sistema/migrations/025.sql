CREATE TABLE municipal_authorizations_v25 (
  entity_id INTEGER NOT NULL REFERENCES entities(id),
  year INTEGER NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  position INTEGER NOT NULL CHECK (position > 0),
  url TEXT NOT NULL,
  updated_by INTEGER NOT NULL REFERENCES administrators(id),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  title TEXT CHECK (title IS NULL OR length(trim(title)) BETWEEN 1 AND 120),
  PRIMARY KEY (entity_id, year, position)
);

INSERT INTO municipal_authorizations_v25 (entity_id, year, position, url, updated_by, updated_at, title)
  SELECT entity_id, year, 1, url, updated_by, updated_at, title FROM municipal_authorizations;
DROP TABLE municipal_authorizations;
ALTER TABLE municipal_authorizations_v25 RENAME TO municipal_authorizations;
PRAGMA user_version = 25;
