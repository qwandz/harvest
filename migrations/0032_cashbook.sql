CREATE TABLE cash_workbooks (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 period TEXT NOT NULL CHECK(length(period)=7),
 opening INTEGER NOT NULL CHECK(typeof(opening)='integer' AND opening BETWEEN 0 AND 9999999999),
 revision TEXT NOT NULL,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,period)
);
CREATE TABLE cash_work_entries (
 id TEXT PRIMARY KEY,
 book_id TEXT NOT NULL REFERENCES cash_workbooks(id),
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 400),
 entry_date TEXT NOT NULL CHECK(length(entry_date)=10),
 direction TEXT NOT NULL CHECK(direction IN ('in','out')),
 amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount BETWEEN 1 AND 9999999999),
 description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 180),
 reference TEXT CHECK(reference IS NULL OR length(reference) BETWEEN 1 AND 64),
 reversal_of TEXT UNIQUE REFERENCES cash_work_entries(id),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(book_id,ordinal)
);
CREATE INDEX cash_work_entries_scope ON cash_work_entries(book_id,entry_date,ordinal);
CREATE TRIGGER cash_workbook_scope BEFORE INSERT ON cash_workbooks
WHEN NOT EXISTS(SELECT 1 FROM clients WHERE clients.id=NEW.client_id AND clients.workspace_id=NEW.workspace_id)
BEGIN SELECT RAISE(ABORT,'cash_workbook_scope'); END;
CREATE TRIGGER cash_workbook_limit BEFORE INSERT ON cash_workbooks
WHEN (SELECT count(*) FROM cash_workbooks WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=120
BEGIN SELECT RAISE(ABORT,'cash_workbook_limit'); END;
CREATE TRIGGER cash_workbook_immutable BEFORE UPDATE ON cash_workbooks
WHEN NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.period<>OLD.period OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 OR (NEW.opening<>OLD.opening AND EXISTS(SELECT 1 FROM cash_work_entries WHERE book_id=OLD.id))
BEGIN SELECT RAISE(ABORT,'cash_workbook_immutable'); END;
CREATE TRIGGER cash_workbook_no_delete BEFORE DELETE ON cash_workbooks BEGIN SELECT RAISE(ABORT,'cash_workbook_immutable'); END;
CREATE TRIGGER cash_entry_guard BEFORE INSERT ON cash_work_entries
WHEN NOT EXISTS(SELECT 1 FROM cash_workbooks b WHERE b.id=NEW.book_id AND substr(NEW.entry_date,1,7)=b.period)
 OR NEW.ordinal<>(SELECT coalesce(max(ordinal),0)+1 FROM cash_work_entries WHERE book_id=NEW.book_id)
 OR (NEW.reversal_of IS NULL AND (SELECT count(*) FROM cash_work_entries WHERE book_id=NEW.book_id AND reversal_of IS NULL)>=200)
 OR (NEW.reversal_of IS NOT NULL AND NOT EXISTS(SELECT 1 FROM cash_work_entries e WHERE e.id=NEW.reversal_of AND e.book_id=NEW.book_id AND e.entry_date=NEW.entry_date AND e.direction<>NEW.direction AND e.amount=NEW.amount AND e.reversal_of IS NULL))
BEGIN SELECT RAISE(ABORT,'cash_entry_guard'); END;
CREATE TRIGGER cash_entry_revision AFTER INSERT ON cash_work_entries
BEGIN UPDATE cash_workbooks SET revision=NEW.id WHERE id=NEW.book_id; END;
CREATE TRIGGER cash_entry_no_update BEFORE UPDATE ON cash_work_entries BEGIN SELECT RAISE(ABORT,'cash_entry_immutable'); END;
CREATE TRIGGER cash_entry_no_delete BEFORE DELETE ON cash_work_entries BEGIN SELECT RAISE(ABORT,'cash_entry_immutable'); END;
