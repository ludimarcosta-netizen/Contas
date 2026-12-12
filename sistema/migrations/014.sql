CREATE TRIGGER freeze_expense_attachments_insert BEFORE INSERT ON expense_attachments
WHEN EXISTS (
  SELECT 1 FROM expenses x WHERE x.id = NEW.expense_id AND (
    x.status = 'withdrawn'
    OR EXISTS (SELECT 1 FROM accounting_years y WHERE y.entity_id = x.entity_id AND y.year = x.year AND y.closed_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = x.entity_id AND r.year = x.year
      AND x.month BETWEEN r.month AND coalesce(r.end_month,r.month) AND r.closed_at IS NOT NULL)
  )
)
BEGIN SELECT RAISE(ABORT, 'ACCOUNTING_CLOSED'); END;

CREATE TRIGGER freeze_expense_attachments_update BEFORE UPDATE ON expense_attachments
WHEN EXISTS (
  SELECT 1 FROM expenses x WHERE x.id IN (OLD.expense_id,NEW.expense_id) AND (
    x.status = 'withdrawn'
    OR EXISTS (SELECT 1 FROM accounting_years y WHERE y.entity_id = x.entity_id AND y.year = x.year AND y.closed_at IS NOT NULL)
    OR EXISTS (SELECT 1 FROM accounting_reports r WHERE r.entity_id = x.entity_id AND r.year = x.year
      AND x.month BETWEEN r.month AND coalesce(r.end_month,r.month) AND r.closed_at IS NOT NULL)
  )
)
BEGIN SELECT RAISE(ABORT, 'ACCOUNTING_CLOSED'); END;
PRAGMA user_version = 14;
