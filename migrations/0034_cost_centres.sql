CREATE TABLE cost_centres (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100), name_key TEXT NOT NULL, UNIQUE(workspace_id,client_id,name_key)
);
CREATE TABLE cost_budgets (
 id TEXT PRIMARY KEY, centre_id TEXT NOT NULL REFERENCES cost_centres(id), period TEXT NOT NULL CHECK(length(period)=7),
 budget INTEGER NOT NULL CHECK(typeof(budget)='integer' AND budget BETWEEN 0 AND 9999999999), revision TEXT NOT NULL,
 UNIQUE(centre_id,period)
);
CREATE TABLE cost_entries (
 id TEXT PRIMARY KEY, budget_id TEXT NOT NULL REFERENCES cost_budgets(id), ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 200),
 entry_date TEXT NOT NULL CHECK(length(entry_date)=10), amount INTEGER NOT NULL CHECK(typeof(amount)='integer' AND amount BETWEEN 1 AND 9999999999),
 description TEXT NOT NULL CHECK(length(description) BETWEEN 1 AND 180), reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 80),
 reversal_of TEXT UNIQUE REFERENCES cost_entries(id), created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(budget_id,ordinal)
);
CREATE INDEX cost_entries_book ON cost_entries(budget_id,ordinal);
CREATE TRIGGER centre_scope BEFORE INSERT ON cost_centres WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM cost_centres WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=30
BEGIN SELECT RAISE(ABORT,'cost_guard'); END;
CREATE TRIGGER cost_budget_cap BEFORE INSERT ON cost_budgets WHEN (SELECT count(*) FROM cost_budgets WHERE centre_id=NEW.centre_id)>=120
BEGIN SELECT RAISE(ABORT,'cost_guard'); END;
CREATE TRIGGER cost_budget_update BEFORE UPDATE ON cost_budgets WHEN NEW.id<>OLD.id OR NEW.centre_id<>OLD.centre_id OR NEW.period<>OLD.period OR NEW.revision=OLD.revision
 OR (NEW.budget<>OLD.budget AND EXISTS(SELECT 1 FROM cost_entries WHERE budget_id=OLD.id))
BEGIN SELECT RAISE(ABORT,'cost_guard'); END;
CREATE TRIGGER cost_entry_guard BEFORE INSERT ON cost_entries WHEN
 NOT EXISTS(SELECT 1 FROM cost_budgets b WHERE b.id=NEW.budget_id AND b.period=substr(NEW.entry_date,1,7))
 OR NEW.ordinal<>(SELECT coalesce(max(ordinal),0)+1 FROM cost_entries WHERE budget_id=NEW.budget_id)
 OR (NEW.reversal_of IS NULL AND (SELECT count(*) FROM cost_entries WHERE budget_id=NEW.budget_id AND reversal_of IS NULL)>=100)
 OR (NEW.reversal_of IS NULL AND EXISTS(SELECT 1 FROM cost_entries e WHERE e.budget_id=NEW.budget_id AND e.reference=NEW.reference AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM cost_entries r WHERE r.reversal_of=e.id)))
 OR (NEW.reversal_of IS NOT NULL AND NOT EXISTS(SELECT 1 FROM cost_entries e WHERE e.id=NEW.reversal_of AND e.budget_id=NEW.budget_id AND e.amount=NEW.amount AND e.entry_date=NEW.entry_date AND e.reference=NEW.reference AND e.reversal_of IS NULL))
BEGIN SELECT RAISE(ABORT,'cost_guard'); END;
CREATE TRIGGER cost_entry_revision AFTER INSERT ON cost_entries BEGIN UPDATE cost_budgets SET revision=NEW.id WHERE id=NEW.budget_id; END;
CREATE TRIGGER cost_entries_no_update BEFORE UPDATE ON cost_entries BEGIN SELECT RAISE(ABORT,'cost_immutable'); END;
CREATE TRIGGER cost_entries_no_delete BEFORE DELETE ON cost_entries BEGIN SELECT RAISE(ABORT,'cost_immutable'); END;
CREATE TRIGGER cost_budgets_no_delete BEFORE DELETE ON cost_budgets BEGIN SELECT RAISE(ABORT,'cost_immutable'); END;
CREATE TRIGGER cost_centres_no_update BEFORE UPDATE ON cost_centres BEGIN SELECT RAISE(ABORT,'cost_immutable'); END;
CREATE TRIGGER cost_centres_no_delete BEFORE DELETE ON cost_centres BEGIN SELECT RAISE(ABORT,'cost_immutable'); END;
