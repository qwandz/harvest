-- Owner-private historical ledger evidence. Never a journal or official trial balance.
CREATE TABLE historical_ledger (
 id TEXT NOT NULL PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 namespace TEXT NOT NULL CHECK(length(namespace) BETWEEN 1 AND 80 AND namespace NOT GLOB '*[^a-z0-9._-]*' AND substr(namespace,1,1) GLOB '[a-z0-9]'),
 source TEXT NOT NULL CHECK(length(source) BETWEEN 1 AND 160),owner_cui TEXT NOT NULL,
 owner_json TEXT NOT NULL CHECK(json_valid(owner_json) AND json_type(owner_json)='object'),
 period_from TEXT NOT NULL CHECK(date(period_from,'+0 days') IS period_from),period_to TEXT NOT NULL CHECK(date(period_to,'+0 days') IS period_to AND period_to>=period_from),
 currency TEXT NOT NULL CHECK(length(currency)=3),
 opening TEXT NOT NULL,transactions TEXT NOT NULL,closing TEXT NOT NULL,
 provenance_json TEXT NOT NULL CHECK(json_valid(provenance_json) AND json_type(provenance_json)='object'),
 projection_json TEXT NOT NULL CHECK(json_valid(projection_json) AND json_type(projection_json)='object'),
 projection_status TEXT NOT NULL CHECK(projection_status IN ('matched','mismatch')),
 fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','acknowledged','rejected')),
 revision TEXT NOT NULL UNIQUE,reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK(json_extract(projection_json,'$.status') IS projection_status),
 CHECK(state<>'reviewed' OR projection_status='matched'),CHECK(state<>'acknowledged' OR projection_status='mismatch'),
 UNIQUE(workspace_id,client_id,namespace,source,period_from,period_to,currency),UNIQUE(workspace_id,client_id,fingerprint)
);
CREATE INDEX historical_ledger_list ON historical_ledger(workspace_id,client_id,period_to DESC,id);
CREATE TABLE historical_ledger_sources (
 ledger_id TEXT NOT NULL REFERENCES historical_ledger(id),workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 kind TEXT NOT NULL CHECK(kind IN ('opening','transactions','closing')),
 file_sha256 TEXT NOT NULL CHECK(length(file_sha256)=64 AND file_sha256 NOT GLOB '*[^0-9a-f]*'),
 has_rows INTEGER NOT NULL CHECK(has_rows IN (0,1)),PRIMARY KEY(ledger_id,kind)
);
-- Header-only movements may legitimately be identical across periods. Opening
-- and closing can share content on a one-day period or at adjacent boundaries;
-- scope exact replay to each source role, while the snapshot fingerprint is global per firm.
CREATE UNIQUE INDEX historical_ledger_source_replay ON historical_ledger_sources(workspace_id,kind,file_sha256) WHERE has_rows=1;
CREATE TABLE historical_ledger_versions (
 ledger_id TEXT NOT NULL REFERENCES historical_ledger(id),revision TEXT NOT NULL UNIQUE,
 version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 state TEXT NOT NULL CHECK(state IN ('pending','reviewed','acknowledged','rejected')),
 reason TEXT NOT NULL CHECK(length(reason)<=180),changed_by TEXT NOT NULL REFERENCES users(id),
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(ledger_id,version_no)
);
CREATE TRIGGER historical_ledger_insert BEFORE INSERT ON historical_ledger WHEN
 NEW.state<>'pending' OR NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id AND ltrim(CASE WHEN upper(substr(trim(cui),1,2))='RO' THEN ltrim(substr(trim(cui),3)) ELSE trim(cui) END,'0')=NEW.owner_cui)
 OR (SELECT count(*) FROM clients WHERE workspace_id=NEW.workspace_id AND ltrim(CASE WHEN upper(substr(trim(cui),1,2))='RO' THEN ltrim(substr(trim(cui),3)) ELSE trim(cui) END,'0')=NEW.owner_cui)<>1
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM historical_ledger WHERE workspace_id=NEW.workspace_id)>=200
BEGIN SELECT RAISE(ABORT,'historical_ledger_guard'); END;
CREATE TRIGGER historical_ledger_initial AFTER INSERT ON historical_ledger BEGIN
 INSERT INTO historical_ledger_sources(ledger_id,workspace_id,kind,file_sha256,has_rows) VALUES
 (NEW.id,NEW.workspace_id,'opening',json_extract(NEW.provenance_json,'$.opening.file_sha256'),1),
 (NEW.id,NEW.workspace_id,'transactions',json_extract(NEW.provenance_json,'$.transactions.file_sha256'),json_extract(NEW.projection_json,'$.lines_count')>0),
 (NEW.id,NEW.workspace_id,'closing',json_extract(NEW.provenance_json,'$.closing.file_sha256'),1);
 INSERT INTO historical_ledger_versions(ledger_id,revision,version_no,state,reason,changed_by) VALUES(NEW.id,NEW.revision,1,NEW.state,NEW.reason,NEW.changed_by);
END;
CREATE TRIGGER historical_ledger_sources_insert BEFORE INSERT ON historical_ledger_sources WHEN
 NOT EXISTS(SELECT 1 FROM historical_ledger l WHERE l.id=NEW.ledger_id AND l.workspace_id=NEW.workspace_id AND json_extract(l.provenance_json,'$.'||NEW.kind||'.file_sha256')=NEW.file_sha256 AND NEW.has_rows=(NEW.kind<>'transactions' OR json_extract(l.projection_json,'$.lines_count')>0))
BEGIN SELECT RAISE(ABORT,'historical_ledger_guard'); END;
CREATE TRIGGER historical_ledger_update BEFORE UPDATE ON historical_ledger WHEN
 NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.namespace IS NOT OLD.namespace OR NEW.source IS NOT OLD.source OR NEW.owner_cui IS NOT OLD.owner_cui OR NEW.owner_json IS NOT OLD.owner_json
 OR NEW.period_from IS NOT OLD.period_from OR NEW.period_to IS NOT OLD.period_to OR NEW.currency IS NOT OLD.currency
 OR NEW.opening IS NOT OLD.opening OR NEW.transactions IS NOT OLD.transactions OR NEW.closing IS NOT OLD.closing
 OR NEW.provenance_json IS NOT OLD.provenance_json OR NEW.projection_json IS NOT OLD.projection_json OR NEW.projection_status IS NOT OLD.projection_status OR NEW.fingerprint IS NOT OLD.fingerprint
 OR NEW.created_at IS NOT OLD.created_at OR NEW.created_by IS NOT OLD.created_by
 OR NEW.state=OLD.state OR (OLD.state<>'pending' AND NEW.state<>'pending') OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM historical_ledger_versions WHERE ledger_id=OLD.id)>=50
BEGIN SELECT RAISE(ABORT,'historical_ledger_guard'); END;
CREATE TRIGGER historical_ledger_history AFTER UPDATE ON historical_ledger BEGIN
 INSERT INTO historical_ledger_versions(ledger_id,revision,version_no,state,reason,changed_by) VALUES(NEW.id,NEW.revision,(SELECT count(*)+1 FROM historical_ledger_versions WHERE ledger_id=NEW.id),NEW.state,NEW.reason,NEW.changed_by);
END;
CREATE TRIGGER historical_ledger_versions_insert BEFORE INSERT ON historical_ledger_versions WHEN
 NOT EXISTS(SELECT 1 FROM historical_ledger r WHERE r.id=NEW.ledger_id AND r.revision=NEW.revision AND r.state=NEW.state AND r.reason=NEW.reason AND r.changed_by=NEW.changed_by)
 OR NEW.version_no<>(SELECT count(*)+1 FROM historical_ledger_versions WHERE ledger_id=NEW.ledger_id)
BEGIN SELECT RAISE(ABORT,'historical_ledger_guard'); END;
CREATE TRIGGER historical_ledger_no_delete BEFORE DELETE ON historical_ledger BEGIN SELECT RAISE(ABORT,'historical_ledger_immutable'); END;
CREATE TRIGGER historical_ledger_sources_no_update BEFORE UPDATE ON historical_ledger_sources BEGIN SELECT RAISE(ABORT,'historical_ledger_immutable'); END;
CREATE TRIGGER historical_ledger_sources_no_delete BEFORE DELETE ON historical_ledger_sources BEGIN SELECT RAISE(ABORT,'historical_ledger_immutable'); END;
CREATE TRIGGER historical_ledger_versions_no_update BEFORE UPDATE ON historical_ledger_versions BEGIN SELECT RAISE(ABORT,'historical_ledger_immutable'); END;
CREATE TRIGGER historical_ledger_versions_no_delete BEFORE DELETE ON historical_ledger_versions BEGIN SELECT RAISE(ABORT,'historical_ledger_immutable'); END;
