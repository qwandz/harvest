-- External import observations are private and append-only. No import or
-- accounting action is performed and no SAGA status or document row is updated.
CREATE TABLE export_evidence_reviews(
 id TEXT PRIMARY KEY NOT NULL,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 export_id TEXT NOT NULL REFERENCES exports(id),
 version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 30),
 revision TEXT NOT NULL UNIQUE CHECK(length(revision)=36),
 previous_revision TEXT REFERENCES export_evidence_reviews(revision),
 source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^a-f0-9]*'),
 manifest_sha256 TEXT NOT NULL CHECK(length(manifest_sha256)=64 AND manifest_sha256 NOT GLOB '*[^a-f0-9]*'),
 manifest_json TEXT NOT NULL CHECK(length(manifest_json)<=650000 AND json_valid(manifest_json) AND json_type(manifest_json)='object'),
 result_json TEXT NOT NULL CHECK(length(result_json)<=60000 AND json_valid(result_json) AND json_type(result_json)='array' AND json_array_length(result_json) BETWEEN 1 AND 100),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(export_id,version_no),
 CHECK((version_no=1 AND previous_revision IS NULL) OR (version_no>1 AND previous_revision IS NOT NULL))
);
CREATE INDEX export_evidence_reviews_scope ON export_evidence_reviews(workspace_id,client_id,export_id,version_no);
CREATE TRIGGER export_evidence_reviews_scope_insert BEFORE INSERT ON export_evidence_reviews
WHEN NOT EXISTS(SELECT 1 FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=NEW.export_id AND e.workspace_id=NEW.workspace_id AND e.client_id=NEW.client_id AND e.object_key=e.workspace_id||'/exports/'||e.id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NEW.version_no<>coalesce((SELECT max(version_no)+1 FROM export_evidence_reviews WHERE export_id=NEW.export_id),1)
 OR (NEW.version_no>1 AND NOT EXISTS(SELECT 1 FROM export_evidence_reviews WHERE export_id=NEW.export_id AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND version_no=NEW.version_no-1 AND revision=NEW.previous_revision))
BEGIN SELECT RAISE(ABORT,'export_evidence_scope'); END;
CREATE TRIGGER export_evidence_reviews_no_update BEFORE UPDATE ON export_evidence_reviews BEGIN SELECT RAISE(ABORT,'export_evidence_immutable'); END;
CREATE TRIGGER export_evidence_reviews_no_delete BEFORE DELETE ON export_evidence_reviews BEGIN SELECT RAISE(ABORT,'export_evidence_immutable'); END;
