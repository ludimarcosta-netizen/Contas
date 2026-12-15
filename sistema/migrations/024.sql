CREATE TABLE IF NOT EXISTS expense_pdf_inspection (
  expense_id INTEGER PRIMARY KEY REFERENCES expenses(id) ON DELETE CASCADE,
  pdf_hash TEXT NOT NULL,
  page_count INTEGER NOT NULL,
  declared_pages INTEGER,
  inspected_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE accounting_reports ADD COLUMN conference_note_summary TEXT;
ALTER TABLE accounting_reports ADD COLUMN conference_note_pdf BLOB;
PRAGMA user_version = 24;
