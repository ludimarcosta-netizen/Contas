ALTER TABLE accounting_reports ADD COLUMN signature_id TEXT;
ALTER TABLE accounting_reports ADD COLUMN signature_verification TEXT;
PRAGMA user_version = 17;
