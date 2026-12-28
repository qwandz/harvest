-- Private project budget and monthly review evidence. Never updates source records.
CREATE TABLE practice_review_work(
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 mode TEXT NOT NULL CHECK(mode IN ('budget','quality')),
 data TEXT NOT NULL CHECK(json_valid(data) AND json_type(data)='object' AND length(data)<=16000),
 revision TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT
);
CREATE INDEX practice_review_scope ON practice_review_work(workspace_id,client_id,mode,archived_at,updated_at,id);
CREATE TABLE practice_review_versions(
 record_id TEXT NOT NULL REFERENCES practice_review_work(id), version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 revision TEXT NOT NULL UNIQUE, changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL CHECK(length(reason)<=180), snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(record_id,version_no)
);
CREATE TRIGGER practice_review_insert BEFORE INSERT ON practice_review_work WHEN
 NEW.reason<>'' OR NEW.archived_at IS NOT NULL OR NEW.changed_by<>NEW.created_by
 OR NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM practice_review_work WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND mode=NEW.mode)>=100
BEGIN SELECT RAISE(ABORT,'practice_review_guard'); END;
CREATE TRIGGER practice_review_update BEFORE UPDATE ON practice_review_work WHEN
 OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.mode<>OLD.mode
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.archived_at IS NOT NULL AND NEW.data<>OLD.data)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM practice_review_versions WHERE record_id=OLD.id)>=CASE WHEN NEW.archived_at IS NULL THEN 49 ELSE 50 END
BEGIN SELECT RAISE(ABORT,'practice_review_guard'); END;
CREATE UNIQUE INDEX finance_installment_active ON practice_review_work(workspace_id,client_id,json_extract(data,'$.document_id')) WHERE mode='installments' AND archived_at IS NULL;
CREATE TRIGGER practice_review_ref_insert BEFORE INSERT ON practice_review_work WHEN NEW.mode='installments' AND NOT EXISTS(
 SELECT 1 FROM invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id
 WHERE t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id AND t.document_id=json_extract(NEW.data,'$.document_id') 
 AND t.revision=json_extract(NEW.data,'$.tracking_revision') AND t.source_hash=json_extract(NEW.data,'$.source_hash')
 AND t.direction=json_extract(NEW.data,'$.direction') AND t.basis=json_extract(NEW.data,'$.basis') AND t.currency=json_extract(NEW.data,'$.currency')
 AND t.amount_cents=json_extract(NEW.data,'$.amount_cents') AND d.kind='invoice' AND d.status IN ('approved','exported'))
BEGIN SELECT RAISE(ABORT,'practice_review_guard'); END;
CREATE TRIGGER practice_review_ref_update BEFORE UPDATE OF data ON practice_review_work WHEN NEW.mode='installments' AND (
 json_extract(NEW.data,'$.document_id') IS NOT json_extract(OLD.data,'$.document_id') OR NOT EXISTS(
 SELECT 1 FROM invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id
 WHERE t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id AND t.document_id=json_extract(NEW.data,'$.document_id') 
 AND t.revision=json_extract(NEW.data,'$.tracking_revision') AND t.source_hash=json_extract(NEW.data,'$.source_hash')
 AND t.direction=json_extract(NEW.data,'$.direction') AND t.basis=json_extract(NEW.data,'$.basis') AND t.currency=json_extract(NEW.data,'$.currency')
 AND t.amount_cents=json_extract(NEW.data,'$.amount_cents') AND d.kind='invoice' AND d.status IN ('approved','exported')))
BEGIN SELECT RAISE(ABORT,'practice_review_guard'); END;
CREATE TRIGGER practice_review_refs_0 BEFORE INSERT ON practice_review_work WHEN NEW.mode='budget' AND (
 NOT EXISTS(SELECT 1 FROM practice_projects_work p WHERE p.id=json_extract(NEW.data,'$.project_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.archived_at IS NULL AND p.revision=json_extract(NEW.data,'$.project_revision'))
 OR json_type(NEW.data,'$.logs') IS NOT 'array' OR json_array_length(NEW.data,'$.logs')>100
 OR json_type(NEW.data,'$.costs') IS NOT 'array' OR json_array_length(NEW.data,'$.costs')>25
 OR (SELECT count(DISTINCT json_extract(j.value,'$.id')) FROM json_each(NEW.data,'$.logs') j)<>json_array_length(NEW.data,'$.logs')
 OR EXISTS(SELECT 1 FROM json_each(NEW.data,'$.logs') j WHERE NOT EXISTS(SELECT 1 FROM practice_logs l WHERE l.id=json_extract(j.value,'$.id') AND l.workspace_id=NEW.workspace_id AND l.client_id=NEW.client_id AND l.archived_at IS NULL AND l.revision=json_extract(j.value,'$.revision') AND l.minutes=json_extract(j.value,'$.minutes'))
 OR EXISTS(SELECT 1 FROM practice_review_work p JOIN json_each(p.data,'$.logs') l WHERE p.id<>NEW.id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.mode='budget' AND p.archived_at IS NULL AND json_extract(l.value,'$.id')=json_extract(j.value,'$.id')))
 OR EXISTS(SELECT 1 FROM json_each(NEW.data,'$.costs') j WHERE json_type(j.value,'$.document_id') IS NOT 'null' AND (
 NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(j.value,'$.document_id') AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.status IN ('approved','exported'))
 OR EXISTS(SELECT 1 FROM practice_review_work p JOIN json_each(p.data,'$.costs') c WHERE p.id<>NEW.id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.mode='budget' AND p.archived_at IS NULL AND json_extract(c.value,'$.document_id')=json_extract(j.value,'$.document_id')))))
 OR NEW.mode='quality' AND EXISTS(SELECT 1 FROM json_each(NEW.data,'$.criteria') j WHERE json_type(j.value,'$.document_id') IS NOT 'null' AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(j.value,'$.document_id') AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.status IN ('approved','exported'))) BEGIN SELECT RAISE(ABORT,'practice_review_guard'); END;
CREATE TRIGGER practice_review_refs_1 BEFORE UPDATE OF data ON practice_review_work WHEN NEW.mode='budget' AND (
 NOT EXISTS(SELECT 1 FROM practice_projects_work p WHERE p.id=json_extract(NEW.data,'$.project_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.archived_at IS NULL AND p.revision=json_extract(NEW.data,'$.project_revision'))
 OR json_type(NEW.data,'$.logs') IS NOT 'array' OR json_array_length(NEW.data,'$.logs')>100
 OR json_type(NEW.data,'$.costs') IS NOT 'array' OR json_array_length(NEW.data,'$.costs')>25
 OR (SELECT count(DISTINCT json_extract(j.value,'$.id')) FROM json_each(NEW.data,'$.logs') j)<>json_array_length(NEW.data,'$.logs')
 OR EXISTS(SELECT 1 FROM json_each(NEW.data,'$.logs') j WHERE NOT EXISTS(SELECT 1 FROM practice_logs l WHERE l.id=json_extract(j.value,'$.id') AND l.workspace_id=NEW.workspace_id AND l.client_id=NEW.client_id AND l.archived_at IS NULL AND l.revision=json_extract(j.value,'$.revision') AND l.minutes=json_extract(j.value,'$.minutes'))
 OR EXISTS(SELECT 1 FROM practice_review_work p JOIN json_each(p.data,'$.logs') l WHERE p.id<>NEW.id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.mode='budget' AND p.archived_at IS NULL AND json_extract(l.value,'$.id')=json_extract(j.value,'$.id')))
 OR EXISTS(SELECT 1 FROM json_each(NEW.data,'$.costs') j WHERE json_type(j.value,'$.document_id') IS NOT 'null' AND (
 NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(j.value,'$.document_id') AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.status IN ('approved','exported'))
 OR EXISTS(SELECT 1 FROM practice_review_work p JOIN json_each(p.data,'$.costs') c WHERE p.id<>NEW.id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.mode='budget' AND p.archived_at IS NULL AND json_extract(c.value,'$.document_id')=json_extract(j.value,'$.document_id')))))
 OR NEW.mode='quality' AND EXISTS(SELECT 1 FROM json_each(NEW.data,'$.criteria') j WHERE json_type(j.value,'$.document_id') IS NOT 'null' AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(j.value,'$.document_id') AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.status IN ('approved','exported'))) BEGIN SELECT RAISE(ABORT,'practice_review_guard'); END;
CREATE TRIGGER practice_review_identity BEFORE UPDATE ON practice_review_work WHEN (NEW.mode='budget' AND json_extract(NEW.data,'$.project_id') IS NOT json_extract(OLD.data,'$.project_id')) OR (NEW.mode='quality' AND json_extract(NEW.data,'$.period') IS NOT json_extract(OLD.data,'$.period')) BEGIN SELECT RAISE(ABORT,'practice_review_guard'); END;
CREATE TRIGGER practice_review_history_0 AFTER INSERT ON practice_review_work BEGIN
 INSERT INTO practice_review_versions(record_id,version_no,revision,reason,snapshot) VALUES(NEW.id,1,NEW.revision,NEW.reason,json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER practice_review_history_1 AFTER UPDATE ON practice_review_work BEGIN
 INSERT INTO practice_review_versions(record_id,version_no,revision,reason,snapshot) VALUES(NEW.id,(SELECT count(*)+1 FROM practice_review_versions WHERE record_id=NEW.id),NEW.revision,NEW.reason,json_object('id',NEW.id,'client_id',NEW.client_id,'mode',NEW.mode,'data',json(NEW.data),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER practice_review_no_delete BEFORE DELETE ON practice_review_work BEGIN SELECT RAISE(ABORT,'practice_review_immutable'); END;
CREATE TRIGGER practice_review_version_no_update BEFORE UPDATE ON practice_review_versions BEGIN SELECT RAISE(ABORT,'practice_review_immutable'); END;
CREATE TRIGGER practice_review_version_no_delete BEFORE DELETE ON practice_review_versions BEGIN SELECT RAISE(ABORT,'practice_review_immutable'); END;
