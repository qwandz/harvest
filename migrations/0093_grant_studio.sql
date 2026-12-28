-- Owner-private grant preparation. No submission, file read, or external data transfer.
CREATE TABLE grant_studio (
 review_id TEXT PRIMARY KEY REFERENCES grant_reviews(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 review_revision TEXT NOT NULL,
 revision TEXT NOT NULL UNIQUE,
 data TEXT NOT NULL CHECK(json_valid(data) AND json_type(data)='object' AND length(data)<=120000),
 evidence TEXT NOT NULL CHECK(json_valid(evidence) AND json_type(evidence)='array' AND json_array_length(evidence)<=40 AND length(evidence)<=30000),
 frozen TEXT CHECK(frozen IS NULL OR (json_valid(frozen) AND json_type(frozen)='object' AND length(frozen)<=200000)),
 created_by TEXT NOT NULL REFERENCES users(id),
 changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX grant_studio_scope ON grant_studio(workspace_id,client_id,review_id);
CREATE TRIGGER grant_studio_insert BEFORE INSERT ON grant_studio WHEN
 NEW.frozen IS NOT NULL OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM grant_reviews r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.id=NEW.review_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=NEW.review_revision AND r.archived_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'grant_studio_guard'); END;
CREATE TRIGGER grant_studio_update BEFORE UPDATE ON grant_studio WHEN
 OLD.frozen IS NOT NULL OR NEW.review_id<>OLD.review_id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 OR (NEW.frozen IS NOT NULL AND (NEW.data<>OLD.data OR NEW.evidence<>OLD.evidence OR NEW.review_revision<>OLD.review_revision))
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM grant_reviews r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.id=NEW.review_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=NEW.review_revision AND r.archived_at IS NULL)
 BEGIN SELECT RAISE(ABORT,'grant_studio_guard'); END;
CREATE TRIGGER grant_studio_no_delete BEFORE DELETE ON grant_studio
 BEGIN SELECT RAISE(ABORT,'grant_studio_immutable'); END;
