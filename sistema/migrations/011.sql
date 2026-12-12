ALTER TABLE entity_logos ADD COLUMN revision TEXT NOT NULL DEFAULT 'initial';
PRAGMA user_version = 11;
