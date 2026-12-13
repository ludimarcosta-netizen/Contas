ALTER TABLE accounting_reports ADD COLUMN bank_statement BLOB;
ALTER TABLE accounting_reports ADD COLUMN submission_pdf BLOB;
PRAGMA user_version = 20;
