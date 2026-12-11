ALTER TABLE administrative_imports ADD COLUMN published_by INTEGER REFERENCES administrators(id);
ALTER TABLE administrative_imports ADD COLUMN published_at TEXT;
ALTER TABLE expenses ADD COLUMN document_type TEXT NOT NULL DEFAULT 'invoice' CHECK (document_type IN ('invoice','boleto'));
PRAGMA user_version = 4;
