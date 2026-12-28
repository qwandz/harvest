-- Private, manually transcribed grant criteria; no external queries or eligibility decision.
CREATE TABLE grant_match_evidence (
 review_id TEXT PRIMARY KEY REFERENCES grant_reviews(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 review_revision TEXT NOT NULL,revision TEXT NOT NULL UNIQUE,
 data TEXT NOT NULL CHECK(json_valid(data) AND json_type(data)='object' AND length(data)<=60000),
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX grant_match_scope ON grant_match_evidence(workspace_id,client_id,review_id);
CREATE TRIGGER grant_match_insert BEFORE INSERT ON grant_match_evidence WHEN
 NEW.changed_by<>NEW.created_by OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM grant_reviews r WHERE r.id=NEW.review_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=NEW.review_revision AND r.archived_at IS NULL)
BEGIN SELECT RAISE(ABORT,'grant_match_guard'); END;
CREATE TRIGGER grant_match_update BEFORE UPDATE ON grant_match_evidence WHEN
 NEW.review_id<>OLD.review_id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=u.id))
 OR NOT EXISTS(SELECT 1 FROM grant_reviews r WHERE r.id=NEW.review_id AND r.workspace_id=NEW.workspace_id AND r.client_id=NEW.client_id AND r.revision=NEW.review_revision AND r.archived_at IS NULL)
BEGIN SELECT RAISE(ABORT,'grant_match_guard'); END;
CREATE TRIGGER grant_match_no_delete BEFORE DELETE ON grant_match_evidence BEGIN SELECT RAISE(ABORT,'grant_match_guard'); END;
