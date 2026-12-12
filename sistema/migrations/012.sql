ALTER TABLE accounting_reports ADD COLUMN end_month INTEGER CHECK(end_month BETWEEN month AND 12);
ALTER TABLE accounting_reports ADD COLUMN delivered_externally INTEGER NOT NULL DEFAULT 0
  CHECK(delivered_externally IN (0,1) AND (delivered_externally = 0 OR closed_at IS NOT NULL));

DROP TRIGGER accounting_expenses_insert;
DROP TRIGGER accounting_expenses_update;

CREATE TRIGGER accounting_expenses_insert BEFORE INSERT ON expenses
WHEN EXISTS (SELECT 1 FROM accounting_years y WHERE y.entity_id = NEW.entity_id AND y.year = NEW.year AND y.closed_at IS NOT NULL)
  OR EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = NEW.entity_id AND r.year = NEW.year
    AND NEW.month BETWEEN r.month AND coalesce(r.end_month, r.month) AND r.closed_at IS NOT NULL)
BEGIN SELECT RAISE(ABORT, 'ACCOUNTING_CLOSED'); END;

CREATE TRIGGER accounting_expenses_update BEFORE UPDATE ON expenses
WHEN EXISTS (SELECT 1 FROM accounting_years y WHERE y.closed_at IS NOT NULL AND
    ((y.entity_id = OLD.entity_id AND y.year = OLD.year) OR (y.entity_id = NEW.entity_id AND y.year = NEW.year)))
  OR EXISTS (SELECT 1 FROM accounting_reports r WHERE r.closed_at IS NOT NULL AND
    ((r.entity_id = OLD.entity_id AND r.year = OLD.year AND OLD.month BETWEEN r.month AND coalesce(r.end_month, r.month))
    OR (r.entity_id = NEW.entity_id AND r.year = NEW.year AND NEW.month BETWEEN r.month AND coalesce(r.end_month, r.month))))
BEGIN SELECT RAISE(ABORT, 'ACCOUNTING_CLOSED'); END;

CREATE TRIGGER accounting_expand_period AFTER INSERT ON expenses
WHEN NEW.status <> 'withdrawn'
BEGIN
  UPDATE accounting_reports SET end_month = NEW.month
  WHERE id = (SELECT r.id FROM accounting_reports r
    WHERE r.entity_id = NEW.entity_id AND r.year = NEW.year AND r.month <= NEW.month
    ORDER BY r.month DESC LIMIT 1)
  AND closed_at IS NULL AND coalesce(end_month, month) < NEW.month;
END;

PRAGMA user_version = 12;
