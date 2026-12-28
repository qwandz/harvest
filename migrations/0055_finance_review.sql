-- Private FX comparison and selected-balance confirmation worksheets.
-- Neither records an official balance, revaluation, payment or offset.
CREATE TABLE finance_review_work(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 kind TEXT NOT NULL CHECK(kind IN ('fx','balance')),reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 120),reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 240),
 currency TEXT NOT NULL CHECK(currency IN ('RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN')),
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','cancelled')),
 revision TEXT NOT NULL UNIQUE,reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,kind,reference_key),
 CHECK(kind<>'fx' OR currency<>'RON')
);
CREATE INDEX finance_review_scope ON finance_review_work(workspace_id,client_id,kind,created_at,id);
CREATE TABLE finance_review_versions(
 review_id TEXT NOT NULL REFERENCES finance_review_work(id),version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),
 revision TEXT NOT NULL UNIQUE,state TEXT NOT NULL CHECK(state IN ('pending','reviewed','cancelled')),reason TEXT NOT NULL CHECK(length(reason)<=180),
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(review_id,version_no)
);
CREATE TRIGGER finance_review_insert BEFORE INSERT ON finance_review_work WHEN
 NEW.state<>'pending' OR NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM finance_review_work WHERE workspace_id=NEW.workspace_id)>=1000
 OR (NEW.kind='fx' AND (
   json_type(NEW.snapshot,'$.foreign_minor') IS NOT 'integer' OR json_type(NEW.snapshot,'$.carrying_ron_minor') IS NOT 'integer' OR json_type(NEW.snapshot,'$.rate_scaled') IS NOT 'integer'
   OR json_type(NEW.snapshot,'$.converted_ron_minor') IS NOT 'integer' OR json_type(NEW.snapshot,'$.difference_ron_minor') IS NOT 'integer'
   OR abs(json_extract(NEW.snapshot,'$.foreign_minor'))>999999999999 OR abs(json_extract(NEW.snapshot,'$.carrying_ron_minor'))>999999999999
   OR json_extract(NEW.snapshot,'$.rate_scaled') NOT BETWEEN 1 AND 999999999999
   OR abs(json_extract(NEW.snapshot,'$.converted_ron_minor'))>999999999999
   OR json_extract(NEW.snapshot,'$.converted_ron_minor')<>(CASE WHEN json_extract(NEW.snapshot,'$.foreign_minor')<0 THEN -1 ELSE 1 END)*((abs(json_extract(NEW.snapshot,'$.foreign_minor'))/1000000)*json_extract(NEW.snapshot,'$.rate_scaled')+((abs(json_extract(NEW.snapshot,'$.foreign_minor'))%1000000)*json_extract(NEW.snapshot,'$.rate_scaled')+500000)/1000000)
   OR json_extract(NEW.snapshot,'$.difference_ron_minor')<>json_extract(NEW.snapshot,'$.converted_ron_minor')-json_extract(NEW.snapshot,'$.carrying_ron_minor')
 ))
 OR (NEW.kind='balance' AND (
   json_extract(NEW.snapshot,'$.basis') IS NOT 'manual' OR json_extract(NEW.snapshot,'$.direction') NOT IN ('incoming','outgoing')
   OR json_type(NEW.snapshot,'$.documents') IS NOT 'array' OR json_array_length(NEW.snapshot,'$.documents') NOT BETWEEN 1 AND 25
   OR json_type(NEW.snapshot,'$.selected_minor') IS NOT 'integer' OR json_type(NEW.snapshot,'$.confirmed_minor') IS NOT 'integer' OR json_type(NEW.snapshot,'$.difference_minor') IS NOT 'integer'
   OR json_extract(NEW.snapshot,'$.selected_minor')<>(SELECT sum(json_extract(value,'$.remaining_minor')) FROM json_each(NEW.snapshot,'$.documents'))
   OR json_extract(NEW.snapshot,'$.difference_minor')<>json_extract(NEW.snapshot,'$.confirmed_minor')-json_extract(NEW.snapshot,'$.selected_minor')
   OR (SELECT count(DISTINCT json_extract(value,'$.id')) FROM json_each(NEW.snapshot,'$.documents'))<>json_array_length(NEW.snapshot,'$.documents')
   OR (json_extract(NEW.snapshot,'$.document_id') IS NOT NULL AND NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(NEW.snapshot,'$.document_id') AND d.workspace_id=NEW.workspace_id AND d.client_id=NEW.client_id AND d.status<>'rejected'))
   OR EXISTS(SELECT 1 FROM json_each(NEW.snapshot,'$.documents') x WHERE NOT EXISTS(
    SELECT 1 FROM invoice_tracking t JOIN documents d ON d.id=t.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id
    WHERE t.document_id=json_extract(x.value,'$.id') AND t.workspace_id=NEW.workspace_id AND t.client_id=NEW.client_id
    AND d.kind='invoice' AND d.status IN ('approved','exported') AND t.direction=json_extract(NEW.snapshot,'$.direction') AND t.currency=NEW.currency
    AND t.revision=json_extract(x.value,'$.revision') AND t.source_hash=json_extract(x.value,'$.source_hash')
    AND t.amount_cents-coalesce((SELECT sum(p.amount_cents) FROM invoice_tracking_payments p WHERE p.document_id=t.document_id AND p.workspace_id=t.workspace_id AND p.client_id=t.client_id),0)=json_extract(x.value,'$.remaining_minor')
    AND json_extract(x.value,'$.remaining_minor')>0
    AND (SELECT count(*) FROM invoice_tracking_payments p WHERE p.document_id=t.document_id AND p.workspace_id=t.workspace_id AND p.client_id=t.client_id)=json_extract(x.value,'$.payment_count')
    AND NOT EXISTS(SELECT 1 FROM bank_allocations a WHERE a.document_id=t.document_id AND a.workspace_id=t.workspace_id AND a.client_id=t.client_id)
    AND NOT EXISTS(SELECT 1 FROM bank_links l WHERE l.document_id=t.document_id)
   ))
 ))
BEGIN SELECT RAISE(ABORT,'finance_review_guard'); END;
CREATE TRIGGER finance_review_update BEFORE UPDATE ON finance_review_work WHEN
 OLD.state='cancelled' OR NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.kind IS NOT OLD.kind OR NEW.reference IS NOT OLD.reference OR NEW.reference_key IS NOT OLD.reference_key OR NEW.currency IS NOT OLD.currency OR NEW.snapshot IS NOT OLD.snapshot
 OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at OR NEW.revision=OLD.revision OR NEW.state=OLD.state OR length(trim(NEW.reason))=0
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM finance_review_versions WHERE review_id=OLD.id)>=CASE WHEN NEW.state='cancelled' THEN 50 ELSE 49 END
BEGIN SELECT RAISE(ABORT,'finance_review_guard'); END;
CREATE TRIGGER finance_review_initial AFTER INSERT ON finance_review_work BEGIN
 INSERT INTO finance_review_versions(review_id,version_no,revision,state,reason) VALUES(NEW.id,1,NEW.revision,NEW.state,NEW.reason);
END;
CREATE TRIGGER finance_review_history AFTER UPDATE ON finance_review_work BEGIN
 INSERT INTO finance_review_versions(review_id,version_no,revision,state,reason) VALUES(NEW.id,(SELECT count(*)+1 FROM finance_review_versions WHERE review_id=NEW.id),NEW.revision,NEW.state,NEW.reason);
END;
CREATE TRIGGER finance_review_version_guard BEFORE INSERT ON finance_review_versions WHEN
 NOT EXISTS(SELECT 1 FROM finance_review_work WHERE id=NEW.review_id AND revision=NEW.revision AND state=NEW.state AND reason=NEW.reason)
 OR NEW.version_no<>(SELECT count(*)+1 FROM finance_review_versions WHERE review_id=NEW.review_id)
BEGIN SELECT RAISE(ABORT,'finance_review_guard'); END;
CREATE TRIGGER finance_review_no_delete BEFORE DELETE ON finance_review_work BEGIN SELECT RAISE(ABORT,'finance_review_immutable'); END;
CREATE TRIGGER finance_review_version_no_update BEFORE UPDATE ON finance_review_versions BEGIN SELECT RAISE(ABORT,'finance_review_immutable'); END;
CREATE TRIGGER finance_review_version_no_delete BEFORE DELETE ON finance_review_versions BEGIN SELECT RAISE(ABORT,'finance_review_immutable'); END;
