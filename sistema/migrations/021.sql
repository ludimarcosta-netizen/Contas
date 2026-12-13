ALTER TABLE municipal_authorizations ADD COLUMN title TEXT
  CHECK (title IS NULL OR length(trim(title)) BETWEEN 1 AND 120);
PRAGMA user_version = 21;
