-- Manual reconciliation only. Every change is a separate private revision.
CREATE TABLE etva_row_reviews(
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),period TEXT NOT NULL,
 row_code TEXT NOT NULL,measure TEXT NOT NULL CHECK(measure IN ('base','vat')),
 revision INTEGER NOT NULL CHECK(revision>=1),
 payload TEXT NOT NULL CHECK(json_valid(payload) AND length(payload)<=4096),
 created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,period,row_code,measure,revision)
);
CREATE TRIGGER etva_review_scope BEFORE INSERT ON etva_row_reviews
WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant')
 OR NEW.revision<>1+coalesce((SELECT max(revision) FROM etva_row_reviews WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND period=NEW.period AND row_code=NEW.row_code AND measure=NEW.measure),0)
BEGIN SELECT RAISE(ABORT,'etva_revision'); END;
CREATE TRIGGER etva_review_no_update BEFORE UPDATE ON etva_row_reviews
BEGIN SELECT RAISE(ABORT,'etva_immutable'); END;
CREATE TRIGGER etva_review_no_delete BEFORE DELETE ON etva_row_reviews
BEGIN SELECT RAISE(ABORT,'etva_immutable'); END;
