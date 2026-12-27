-- Private, manually verified grant dossiers. No applicant details are sent upstream.
CREATE TABLE grant_reviews (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id), title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 240),
 source_url TEXT NOT NULL CHECK(length(source_url) BETWEEN 12 AND 2048),
 deadline TEXT CHECK(deadline IS NULL OR length(deadline)=10),
 checklist TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(checklist) AND json_type(checklist)='object'),
 revision TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 archived_at TEXT, UNIQUE(workspace_id,client_id,source_url,title)
);
CREATE INDEX grant_review_scope ON grant_reviews(workspace_id,archived_at,updated_at);
CREATE TRIGGER grant_review_insert_guard BEFORE INSERT ON grant_reviews WHEN
 NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM grant_reviews WHERE workspace_id=NEW.workspace_id)>=200
 OR (SELECT count(*) FROM grant_reviews WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=30
 BEGIN SELECT RAISE(ABORT,'grant_review_guard'); END;
CREATE TRIGGER grant_review_update_guard BEFORE UPDATE ON grant_reviews WHEN
 OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id
 OR NEW.source_url<>OLD.source_url OR NEW.title<>OLD.title OR NEW.created_by<>OLD.created_by
 OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 BEGIN SELECT RAISE(ABORT,'grant_review_guard'); END;
CREATE TRIGGER grant_review_no_delete BEFORE DELETE ON grant_reviews BEGIN SELECT RAISE(ABORT,'grant_review_guard'); END;
CREATE TABLE grant_discovery_preferences (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id), category TEXT NOT NULL CHECK(length(category) BETWEEN 1 AND 32),
 preference TEXT NOT NULL CHECK(preference IN ('helpful','not_relevant','neutral')), revision TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(workspace_id,category)
);
