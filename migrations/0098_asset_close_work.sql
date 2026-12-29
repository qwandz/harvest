-- Private, append-only evidence; does not mutate the underlying asset register or ledger.
CREATE TABLE asset_close_events (
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 asset_id TEXT NOT NULL DEFAULT '',
 mode TEXT NOT NULL CHECK(mode IN ('asset-lifecycle','asset-inventory','fx-close-evidence')),
 ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 1 AND 100),
 observed_on TEXT NOT NULL CHECK(length(observed_on)=10),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 160),
 payload TEXT NOT NULL CHECK(json_valid(payload) AND length(payload)<=64000),
 asset_revision TEXT,
 document_id TEXT,
 document_hash TEXT,
 document_updated_at TEXT,
 document_status TEXT,
 reversal_of TEXT REFERENCES asset_close_events(id),
 reason TEXT,
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,mode,asset_id,ordinal),
 UNIQUE(reversal_of),
 CHECK((mode='asset-lifecycle' AND asset_id<>'' AND asset_revision IS NOT NULL) OR (mode!='asset-lifecycle' AND asset_id='' AND asset_revision IS NULL)),
 CHECK((document_id IS NULL AND document_hash IS NULL AND document_updated_at IS NULL AND document_status IS NULL) OR (document_id IS NOT NULL AND document_hash IS NOT NULL AND document_updated_at IS NOT NULL AND document_status IN ('approved','exported'))),
 CHECK((reversal_of IS NULL AND reason IS NULL) OR (reversal_of IS NOT NULL AND reason IS NOT NULL))
);
CREATE INDEX asset_close_scope ON asset_close_events(workspace_id,client_id,mode,asset_id,ordinal);
CREATE TRIGGER asset_close_scope_guard BEFORE INSERT ON asset_close_events
WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR (NEW.mode='asset-lifecycle' AND NOT EXISTS(SELECT 1 FROM work_assets a WHERE a.id=NEW.asset_id AND a.workspace_id=NEW.workspace_id AND a.client_id=NEW.client_id AND a.archived_at IS NULL AND a.revision=NEW.asset_revision))
 OR (NEW.reversal_of IS NOT NULL AND NOT EXISTS(SELECT 1 FROM asset_close_events e WHERE e.id=NEW.reversal_of AND e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.mode=NEW.mode AND e.asset_id=NEW.asset_id AND e.reversal_of IS NULL))
BEGIN SELECT RAISE(ABORT,'asset_close_guard'); END;
CREATE TRIGGER asset_close_no_update BEFORE UPDATE ON asset_close_events BEGIN SELECT RAISE(ABORT,'asset_close_immutable'); END;
CREATE TRIGGER asset_close_no_delete BEFORE DELETE ON asset_close_events BEGIN SELECT RAISE(ABORT,'asset_close_immutable'); END;
