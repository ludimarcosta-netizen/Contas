CREATE TABLE entity_stationery (
  entity_id INTEGER PRIMARY KEY REFERENCES entities(id) ON DELETE CASCADE,
  header TEXT NOT NULL DEFAULT '',
  footer TEXT NOT NULL DEFAULT ''
);
PRAGMA user_version = 16;
