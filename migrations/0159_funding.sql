-- Answers that decide which funding programmes fit a firm, and one file per programme the firm asks for.
CREATE TABLE funding_facts(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 facts TEXT NOT NULL CHECK(json_valid(facts) AND length(facts)<=2000),
 revision INTEGER NOT NULL CHECK(revision>0),
 updated_by TEXT NOT NULL REFERENCES users(id),
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,client_id)
);
CREATE TABLE funding_cases(
 id TEXT PRIMARY KEY,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 programme TEXT NOT NULL CHECK(length(programme) BETWEEN 2 AND 60),
 state TEXT NOT NULL DEFAULT 'preparing' CHECK(state IN ('preparing','submitted','approved','refused','dropped')),
 done TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(done) AND length(done)<=4000),
 project TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(project) AND length(project)<=12000),
 figures TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(figures) AND length(figures)<=2000),
 plan TEXT NOT NULL DEFAULT '{}' CHECK(json_valid(plan) AND length(plan)<=60000),
 submitted_on TEXT, reference TEXT NOT NULL DEFAULT '' CHECK(length(reference)<=120),
 revision INTEGER NOT NULL DEFAULT 1 CHECK(revision>0),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(state NOT IN ('submitted','approved','refused') OR (submitted_on IS NOT NULL AND reference<>''))
);
CREATE UNIQUE INDEX funding_case_open ON funding_cases(workspace_id,client_id,programme) WHERE state IN ('preparing','submitted');
CREATE INDEX funding_case_firm ON funding_cases(workspace_id,client_id,updated_at);
CREATE TRIGGER funding_case_same_firm BEFORE UPDATE ON funding_cases
 WHEN NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.programme<>OLD.programme OR NEW.revision<>OLD.revision+1
 BEGIN SELECT RAISE(ABORT,'funding_guard'); END;
