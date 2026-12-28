-- Private dry-run review snapshots only; no document or portal state changes.
CREATE TABLE fiscal_package_reviews (
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,client_id TEXT NOT NULL,period TEXT NOT NULL,
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),selection TEXT NOT NULL CHECK(json_valid(selection)),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot)),note TEXT NOT NULL CHECK(length(note) BETWEEN 1 AND 400),
 reviewed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,period,fingerprint)
);
CREATE INDEX fiscal_package_review_scope ON fiscal_package_reviews(workspace_id,client_id,period,id);
CREATE TRIGGER fiscal_package_review_immutable_u BEFORE UPDATE ON fiscal_package_reviews BEGIN SELECT RAISE(ABORT,'fiscal_package_immutable'); END;
CREATE TRIGGER fiscal_package_review_immutable_d BEFORE DELETE ON fiscal_package_reviews BEGIN SELECT RAISE(ABORT,'fiscal_package_immutable'); END;
