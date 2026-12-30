-- Card receipts are kept beside cash without changing the cash balance.
ALTER TABLE cash_work_entries ADD COLUMN kind TEXT NOT NULL DEFAULT 'cash' CHECK(kind IN ('cash','transfer','pos'));
CREATE TRIGGER cash_entry_kind BEFORE INSERT ON cash_work_entries
WHEN (NEW.kind='pos' AND NEW.reversal_of IS NULL AND NEW.direction<>'in')
 OR (NEW.reversal_of IS NOT NULL AND NOT EXISTS(SELECT 1 FROM cash_work_entries e WHERE e.id=NEW.reversal_of AND e.kind=NEW.kind))
BEGIN SELECT RAISE(ABORT,'cash_entry_guard'); END;
