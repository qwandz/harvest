-- What a journal exported from SAGA said about one Harvest batch. Reports are kept, never edited.
CREATE TABLE saga_comparisons(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), export_id TEXT NOT NULL REFERENCES exports(id),
 edition TEXT NOT NULL CHECK(edition IN ('C','PS','WEB')), place TEXT NOT NULL CHECK(place IN ('test','real')),
 differences INTEGER NOT NULL CHECK(differences>=0), report TEXT NOT NULL CHECK(json_valid(report) AND length(report)<=200000),
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX saga_comparisons_export ON saga_comparisons(workspace_id,export_id,created_at);
CREATE TRIGGER saga_comparisons_fixed BEFORE UPDATE ON saga_comparisons BEGIN SELECT RAISE(ABORT,'saga_comparison_fixed'); END;
CREATE TRIGGER saga_comparisons_scope BEFORE INSERT ON saga_comparisons
WHEN NOT EXISTS(SELECT 1 FROM exports e WHERE e.id=NEW.export_id AND e.workspace_id=NEW.workspace_id)
BEGIN SELECT RAISE(ABORT,'saga_comparison_scope'); END;
