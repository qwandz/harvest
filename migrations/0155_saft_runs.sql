-- History of D406 checks. The XML stays on the accountant's computer; only its fingerprint, counts and ANAF's reported errors are kept.
CREATE TABLE saft_runs(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 report TEXT NOT NULL CHECK(report IN ('L','T','A','C','NL','NT')), starts TEXT NOT NULL, ends TEXT NOT NULL, segment INTEGER NOT NULL, segments INTEGER NOT NULL CHECK(segment BETWEEN 1 AND segments),
 file_name TEXT NOT NULL, sha256 TEXT NOT NULL CHECK(length(sha256)=64), bad INTEGER NOT NULL, checks INTEGER NOT NULL,
 outcome TEXT NOT NULL CHECK(outcome IN ('none','ok','errors')), validator TEXT NOT NULL DEFAULT '', errors INTEGER NOT NULL DEFAULT 0, items TEXT NOT NULL DEFAULT '[]',
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((outcome='none')=(validator='')), CHECK((outcome='errors')=(errors>0))
);
CREATE INDEX saft_runs_client ON saft_runs(workspace_id,client_id,created_at);
CREATE TRIGGER saft_runs_fixed BEFORE UPDATE ON saft_runs BEGIN SELECT RAISE(ABORT,'saft_runs_fixed'); END;
