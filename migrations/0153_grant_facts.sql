-- What a person read in the guide of one funding call. Every save is a new version; nothing is overwritten.
CREATE TABLE grant_call_sheets(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), url TEXT NOT NULL CHECK(url GLOB 'https://*' AND length(url)<=600),
 version INTEGER NOT NULL CHECK(version>0), title TEXT NOT NULL CHECK(length(title) BETWEEN 3 AND 500),
 authority TEXT NOT NULL CHECK(length(authority) BETWEEN 2 AND 200), guide_url TEXT NOT NULL CHECK(guide_url GLOB 'https://*' AND length(guide_url)<=600),
 guide_version TEXT NOT NULL CHECK(length(guide_version) BETWEEN 1 AND 200), corrigenda TEXT NOT NULL DEFAULT '', region TEXT NOT NULL DEFAULT '', caen TEXT NOT NULL DEFAULT '', cofinancing TEXT NOT NULL DEFAULT '',
 deadline TEXT, timezone TEXT NOT NULL DEFAULT '', checked_on TEXT NOT NULL CHECK(length(checked_on)=10),
 author TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,url,version), CHECK((deadline IS NULL)=(timezone=''))
);
CREATE TRIGGER grant_call_sheets_append BEFORE INSERT ON grant_call_sheets
WHEN NEW.version<>coalesce((SELECT max(version) FROM grant_call_sheets WHERE workspace_id=NEW.workspace_id AND url=NEW.url),0)+1
BEGIN SELECT RAISE(ABORT,'grant_sheet_version'); END;
CREATE TRIGGER grant_call_sheets_fixed BEFORE UPDATE ON grant_call_sheets BEGIN SELECT RAISE(ABORT,'grant_sheet_fixed'); END;
-- A prepared file is not a filed one: filing is confirmed separately, with the number the authority gave.
CREATE TABLE grant_submissions(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id), review_id TEXT NOT NULL REFERENCES grant_reviews(id),
 studio_revision TEXT NOT NULL, submitted_on TEXT NOT NULL CHECK(length(submitted_on)=10), place TEXT NOT NULL CHECK(length(place) BETWEEN 2 AND 200), number TEXT NOT NULL CHECK(length(number) BETWEEN 1 AND 120),
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(review_id,number)
);
CREATE TRIGGER grant_submissions_scope BEFORE INSERT ON grant_submissions
WHEN NOT EXISTS(SELECT 1 FROM grant_studio s WHERE s.review_id=NEW.review_id AND s.workspace_id=NEW.workspace_id AND s.client_id=NEW.client_id AND s.revision=NEW.studio_revision AND s.frozen IS NOT NULL)
BEGIN SELECT RAISE(ABORT,'grant_submission_scope'); END;
CREATE TRIGGER grant_submissions_fixed BEFORE UPDATE ON grant_submissions BEGIN SELECT RAISE(ABORT,'grant_submission_fixed'); END;
