-- Harvest AI: official legislation to quote, answers approved by the cabinet, daily allowance.
CREATE TABLE law_editions(
 doc TEXT PRIMARY KEY,
 name TEXT NOT NULL,
 url TEXT NOT NULL,
 edition TEXT NOT NULL,
 version TEXT NOT NULL,
 active_version TEXT,
 parts INTEGER NOT NULL CHECK(parts>0),
 loaded INTEGER NOT NULL DEFAULT 0 CHECK(loaded BETWEEN 0 AND parts),
 loaded_at TEXT
);
CREATE TABLE law_passages(
 id INTEGER PRIMARY KEY,
 doc TEXT NOT NULL,
 version TEXT NOT NULL,
 article TEXT NOT NULL,
 title TEXT NOT NULL,
 section TEXT NOT NULL,
 ord INTEGER NOT NULL,
 body TEXT NOT NULL,
 UNIQUE(doc,version,section,article,ord)
);
CREATE INDEX law_passages_article ON law_passages(doc,article,version,ord);
CREATE VIRTUAL TABLE law_passages_fts USING fts5(title,body,content='law_passages',content_rowid='id',tokenize='unicode61 remove_diacritics 2');
CREATE TRIGGER law_passages_added AFTER INSERT ON law_passages BEGIN
 INSERT INTO law_passages_fts(rowid,title,body) VALUES(NEW.id,NEW.title,NEW.body);
END;
CREATE TRIGGER law_passages_removed AFTER DELETE ON law_passages BEGIN
 INSERT INTO law_passages_fts(law_passages_fts,rowid,title,body) VALUES('delete',OLD.id,OLD.title,OLD.body);
END;
-- What the cabinet teaches Harvest AI. Never leaves the workspace; clients receive only approved answers meant for them.
CREATE TABLE assistant_answers(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT REFERENCES clients(id),
 question TEXT NOT NULL CHECK(length(question) BETWEEN 3 AND 600),
 answer TEXT CHECK(answer IS NULL OR length(answer) BETWEEN 2 AND 2000),
 audience TEXT NOT NULL DEFAULT 'cabinet' CHECK(audience IN ('cabinet','clients')),
 state TEXT NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','approved','retired')),
 asked_by TEXT REFERENCES users(id),
 approved_by TEXT REFERENCES users(id),
 review_on TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(state<>'approved' OR (answer IS NOT NULL AND approved_by IS NOT NULL AND review_on IS NOT NULL))
);
CREATE INDEX assistant_answers_state ON assistant_answers(workspace_id,state,updated_at);
CREATE TRIGGER assistant_answers_cap BEFORE INSERT ON assistant_answers
WHEN (SELECT count(*) FROM assistant_answers WHERE workspace_id=NEW.workspace_id AND state<>'retired')>=500
BEGIN SELECT RAISE(ABORT,'assistant_answer_limit'); END;
CREATE TABLE assistant_settings(
 workspace_id TEXT PRIMARY KEY REFERENCES workspaces(id),
 external INTEGER NOT NULL DEFAULT 1 CHECK(external IN (0,1)),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE assistant_usage(
 day TEXT NOT NULL,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 neurons INTEGER NOT NULL DEFAULT 0 CHECK(neurons>=0),
 questions INTEGER NOT NULL DEFAULT 0 CHECK(questions>=0),
 PRIMARY KEY(day,workspace_id)
);
