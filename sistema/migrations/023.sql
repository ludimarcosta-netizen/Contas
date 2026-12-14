CREATE TABLE funding_terms (
  entity_id INTEGER NOT NULL REFERENCES entities(id),
  year INTEGER NOT NULL CHECK(year BETWEEN 1900 AND 2100),
  number TEXT NOT NULL,
  title TEXT NOT NULL,
  cents INTEGER NOT NULL CHECK(cents >= 0),
  PRIMARY KEY(entity_id,year,number)
);
ALTER TABLE expenses ADD COLUMN funding_term TEXT;
CREATE INDEX expenses_public_filters ON expenses(entity_id,status,year,funding_term,month);
CREATE TRIGGER expenses_funding_term_insert BEFORE INSERT ON expenses
WHEN NEW.funding_term IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM funding_terms f WHERE f.entity_id=NEW.entity_id AND f.year=NEW.year AND f.number=NEW.funding_term
)
BEGIN SELECT RAISE(ABORT,'INVALID_FUNDING_TERM'); END;
CREATE TRIGGER expenses_funding_term_update BEFORE UPDATE OF entity_id,year,funding_term ON expenses
WHEN NEW.funding_term IS NOT NULL AND NOT EXISTS(
  SELECT 1 FROM funding_terms f WHERE f.entity_id=NEW.entity_id AND f.year=NEW.year AND f.number=NEW.funding_term
)
BEGIN SELECT RAISE(ABORT,'INVALID_FUNDING_TERM'); END;
PRAGMA user_version = 23;
