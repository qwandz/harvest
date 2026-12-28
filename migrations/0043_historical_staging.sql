-- Owner-private historical source review. Amounts and provenance here are
-- never approved documents, journal entries, invoice tracking or allocations.
CREATE TABLE historical_staging (
 id TEXT NOT NULL PRIMARY KEY,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 namespace TEXT NOT NULL CHECK(length(namespace) BETWEEN 1 AND 80 AND namespace NOT GLOB '*[^a-z0-9._-]*' AND substr(namespace,1,1) GLOB '[a-z0-9]'),
 kind TEXT NOT NULL CHECK(kind IN ('expense','invoice','payment')),
 source_id TEXT NOT NULL CHECK(length(source_id) BETWEEN 1 AND 160),
 owner_ref TEXT NOT NULL CHECK(length(owner_ref) BETWEEN 1 AND 160),
 owner_file_name TEXT NOT NULL CHECK(length(owner_file_name) BETWEEN 1 AND 160),
 owner_file_sha256 TEXT NOT NULL CHECK(length(owner_file_sha256)=64 AND owner_file_sha256 NOT GLOB '*[^0-9a-f]*'),
 owner_table_name TEXT NOT NULL CHECK(length(owner_table_name) BETWEEN 1 AND 100),
 owner_record INTEGER NOT NULL CHECK(typeof(owner_record)='integer' AND owner_record BETWEEN 1 AND 100000000),
 owner_cui TEXT NOT NULL CHECK(length(owner_cui) BETWEEN 2 AND 10 AND owner_cui NOT GLOB '*[^0-9]*'),
 file_name TEXT NOT NULL CHECK(length(file_name) BETWEEN 1 AND 160),
 file_sha256 TEXT NOT NULL CHECK(length(file_sha256)=64 AND file_sha256 NOT GLOB '*[^0-9a-f]*'),
 table_name TEXT NOT NULL CHECK(length(table_name) BETWEEN 1 AND 100),
 record INTEGER NOT NULL CHECK(typeof(record)='integer' AND record BETWEEN 1 AND 100000000),
 source_date TEXT NOT NULL CHECK(source_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(source_date,'+0 days') IS source_date),
 amount_text TEXT NOT NULL CHECK(length(amount_text) BETWEEN 1 AND 14),
 amount_minor INTEGER NOT NULL CHECK(typeof(amount_minor)='integer' AND amount_minor BETWEEN -999999999999 AND 999999999999),
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN')),
 reference TEXT NOT NULL DEFAULT '' CHECK(length(reference)<=160),
 invoice_ref TEXT CHECK(invoice_ref IS NULL OR length(invoice_ref) BETWEEN 1 AND 160),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','rejected')),
 revision TEXT NOT NULL UNIQUE,reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((kind='payment')=(invoice_ref IS NOT NULL)),
 UNIQUE(workspace_id,client_id,namespace,kind,source_id),
 UNIQUE(workspace_id,file_sha256,table_name,record)
);
CREATE INDEX historical_staging_list ON historical_staging(workspace_id,client_id,kind,state,source_date,id);
CREATE INDEX historical_staging_link ON historical_staging(workspace_id,client_id,namespace,owner_ref,invoice_ref,state);
CREATE TABLE historical_staging_versions (
 staging_id TEXT NOT NULL REFERENCES historical_staging(id),
 revision TEXT NOT NULL UNIQUE,version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 state TEXT NOT NULL CHECK(state IN ('pending','reviewed','rejected')),
 reason TEXT NOT NULL CHECK(length(reason)<=180),changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(staging_id,version_no)
);
CREATE TRIGGER historical_staging_insert BEFORE INSERT ON historical_staging WHEN
 NEW.created_by<>NEW.changed_by OR NEW.state<>'pending' OR NEW.reason<>''
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id AND ltrim(CASE WHEN upper(substr(trim(cui),1,2))='RO' THEN ltrim(substr(trim(cui),3)) ELSE trim(cui) END,'0')=NEW.owner_cui)
 OR (SELECT count(*) FROM clients WHERE workspace_id=NEW.workspace_id AND ltrim(CASE WHEN upper(substr(trim(cui),1,2))='RO' THEN ltrim(substr(trim(cui),3)) ELSE trim(cui) END,'0')=NEW.owner_cui)<>1
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM historical_staging WHERE workspace_id=NEW.workspace_id)>=2000
 OR (NEW.kind='payment' AND NOT EXISTS(SELECT 1 FROM historical_staging i WHERE i.workspace_id=NEW.workspace_id AND i.client_id=NEW.client_id AND i.namespace=NEW.namespace AND i.owner_ref=NEW.owner_ref AND i.kind='invoice' AND i.source_id=NEW.invoice_ref AND i.state<>'rejected'))
BEGIN SELECT RAISE(ABORT,'historical_guard'); END;
CREATE TRIGGER historical_staging_update BEFORE UPDATE ON historical_staging WHEN
 NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.namespace IS NOT OLD.namespace OR NEW.kind IS NOT OLD.kind OR NEW.source_id IS NOT OLD.source_id
 OR NEW.owner_ref IS NOT OLD.owner_ref OR NEW.owner_file_name IS NOT OLD.owner_file_name OR NEW.owner_file_sha256 IS NOT OLD.owner_file_sha256
 OR NEW.owner_table_name IS NOT OLD.owner_table_name OR NEW.owner_record IS NOT OLD.owner_record OR NEW.owner_cui IS NOT OLD.owner_cui
 OR NEW.file_name IS NOT OLD.file_name OR NEW.file_sha256 IS NOT OLD.file_sha256 OR NEW.table_name IS NOT OLD.table_name OR NEW.record IS NOT OLD.record
 OR NEW.source_date IS NOT OLD.source_date OR NEW.amount_text IS NOT OLD.amount_text OR NEW.amount_minor IS NOT OLD.amount_minor OR NEW.currency IS NOT OLD.currency
 OR NEW.reference IS NOT OLD.reference OR NEW.invoice_ref IS NOT OLD.invoice_ref
 OR NEW.created_at IS NOT OLD.created_at OR NEW.created_by IS NOT OLD.created_by
 OR NEW.state=OLD.state OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM historical_staging_versions WHERE staging_id=OLD.id)>=50
 OR (NEW.kind='payment' AND NEW.state<>'rejected' AND NOT EXISTS(SELECT 1 FROM historical_staging i WHERE i.workspace_id=NEW.workspace_id AND i.client_id=NEW.client_id AND i.namespace=NEW.namespace AND i.owner_ref=NEW.owner_ref AND i.kind='invoice' AND i.source_id=NEW.invoice_ref AND i.state<>'rejected'))
 OR (NEW.kind='invoice' AND NEW.state='rejected' AND EXISTS(SELECT 1 FROM historical_staging p WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.namespace=NEW.namespace AND p.owner_ref=NEW.owner_ref AND p.kind='payment' AND p.invoice_ref=NEW.source_id AND p.state<>'rejected'))
BEGIN SELECT RAISE(ABORT,'historical_guard'); END;
CREATE TRIGGER historical_staging_initial AFTER INSERT ON historical_staging BEGIN
 INSERT INTO historical_staging_versions(staging_id,revision,version_no,state,reason) VALUES(NEW.id,NEW.revision,1,NEW.state,NEW.reason);
END;
CREATE TRIGGER historical_staging_history AFTER UPDATE ON historical_staging BEGIN
 INSERT INTO historical_staging_versions(staging_id,revision,version_no,state,reason) VALUES(NEW.id,NEW.revision,(SELECT count(*)+1 FROM historical_staging_versions WHERE staging_id=NEW.id),NEW.state,NEW.reason);
END;
CREATE TRIGGER historical_staging_versions_insert BEFORE INSERT ON historical_staging_versions WHEN
 NOT EXISTS(SELECT 1 FROM historical_staging r WHERE r.id=NEW.staging_id AND r.revision=NEW.revision AND r.state=NEW.state AND r.reason=NEW.reason)
 OR NEW.version_no<>(SELECT count(*)+1 FROM historical_staging_versions WHERE staging_id=NEW.staging_id)
BEGIN SELECT RAISE(ABORT,'historical_guard'); END;
CREATE TRIGGER historical_staging_no_delete BEFORE DELETE ON historical_staging BEGIN SELECT RAISE(ABORT,'historical_immutable'); END;
CREATE TRIGGER historical_staging_versions_no_update BEFORE UPDATE ON historical_staging_versions BEGIN SELECT RAISE(ABORT,'historical_immutable'); END;
CREATE TRIGGER historical_staging_versions_no_delete BEFORE DELETE ON historical_staging_versions BEGIN SELECT RAISE(ABORT,'historical_immutable'); END;
