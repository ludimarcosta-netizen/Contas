ALTER TABLE administrative_imports ADD COLUMN document_kind TEXT
  CHECK (document_kind IN ('receipt', 'tariff'));
PRAGMA user_version = 5;
