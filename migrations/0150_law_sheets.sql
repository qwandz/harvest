-- "Ce se schimbă?" for one official item. Every save is a new version with its author; nothing is overwritten.
CREATE TABLE law_sheets(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), url TEXT NOT NULL CHECK(url GLOB 'https://*' AND length(url)<=600),
 version INTEGER NOT NULL CHECK(version>0), title TEXT NOT NULL CHECK(length(title) BETWEEN 5 AND 500),
 status TEXT NOT NULL CHECK(status IN ('published','draft','guidance','press','opinion')),
 act TEXT NOT NULL DEFAULT '', gazette TEXT NOT NULL DEFAULT '', official_url TEXT NOT NULL DEFAULT '', consolidated_url TEXT NOT NULL DEFAULT '', article TEXT NOT NULL DEFAULT '',
 published TEXT, applies TEXT, period TEXT NOT NULL DEFAULT '', taxpayers TEXT NOT NULL CHECK(length(taxpayers) BETWEEN 3 AND 300), action TEXT NOT NULL CHECK(length(action) BETWEEN 3 AND 1000),
 reviewer TEXT NOT NULL DEFAULT '', author TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,url,version),
 CHECK(status<>'published' OR (act<>'' AND gazette<>'' AND official_url<>'' AND article<>'' AND published IS NOT NULL AND applies IS NOT NULL)),
 CHECK(status='published' OR applies IS NULL)
);
CREATE TRIGGER law_sheets_append BEFORE INSERT ON law_sheets
WHEN NEW.version<>coalesce((SELECT max(version) FROM law_sheets WHERE workspace_id=NEW.workspace_id AND url=NEW.url),0)+1
BEGIN SELECT RAISE(ABORT,'law_sheet_version'); END;
CREATE TRIGGER law_sheets_fixed BEFORE UPDATE ON law_sheets BEGIN SELECT RAISE(ABORT,'law_sheet_fixed'); END;
-- Why the last read of a public source failed: it did not answer, or its format changed.
ALTER TABLE public_intelligence_cache ADD COLUMN reason TEXT;
