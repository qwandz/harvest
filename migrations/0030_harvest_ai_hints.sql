CREATE TABLE harvest_ai_hints (
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^a-f0-9]*'),
 field TEXT NOT NULL CHECK(field IN ('name','cui','email')),
 confirmations INTEGER NOT NULL DEFAULT 1 CHECK(confirmations BETWEEN 1 AND 1000),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,fingerprint)
);
CREATE TRIGGER harvest_ai_hints_cap BEFORE INSERT ON harvest_ai_hints
WHEN NOT EXISTS(SELECT 1 FROM harvest_ai_hints WHERE workspace_id=NEW.workspace_id AND fingerprint=NEW.fingerprint)
AND (SELECT count(*) FROM harvest_ai_hints WHERE workspace_id=NEW.workspace_id)>=120
BEGIN SELECT RAISE(ABORT,'harvest_ai_hint_limit'); END;
