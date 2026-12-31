-- One firm taken over from another accountant or program. A lot stays a draft until every total is checked.
CREATE TABLE takeovers(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 50),
 state TEXT NOT NULL DEFAULT 'draft' CHECK(state IN ('draft','approved','discarded')),
 period TEXT NOT NULL CHECK(period GLOB '20[0-9][0-9]-[01][0-9]'),
 source TEXT NOT NULL CHECK(length(source) BETWEEN 2 AND 80),
 data TEXT NOT NULL CHECK(json_valid(data) AND length(data)<=600000),
 issues INTEGER NOT NULL CHECK(issues>=0),
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=250),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 decided_at TEXT,
 UNIQUE(client_id,version),
 CHECK(state<>'approved' OR issues=0 OR length(reason)>=5)
);
CREATE UNIQUE INDEX takeover_one_approved ON takeovers(client_id) WHERE state='approved';
CREATE UNIQUE INDEX takeover_one_draft ON takeovers(client_id) WHERE state='draft';
CREATE TRIGGER takeover_scope BEFORE INSERT ON takeovers
 WHEN NEW.state<>'draft' OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
  OR EXISTS(SELECT 1 FROM takeovers WHERE client_id=NEW.client_id AND state='approved')
 BEGIN SELECT RAISE(ABORT,'takeover_guard'); END;
CREATE TRIGGER takeover_change BEFORE UPDATE ON takeovers
 WHEN OLD.state<>'draft' OR NEW.state NOT IN ('approved','discarded') OR NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id OR NEW.version IS NOT OLD.version OR NEW.period IS NOT OLD.period OR NEW.source IS NOT OLD.source OR NEW.data IS NOT OLD.data OR NEW.issues IS NOT OLD.issues
 BEGIN SELECT RAISE(ABORT,'takeover_guard'); END;
CREATE TRIGGER takeover_no_delete BEFORE DELETE ON takeovers BEGIN SELECT RAISE(ABORT,'takeover_guard'); END;
