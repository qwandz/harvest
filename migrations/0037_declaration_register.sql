CREATE TABLE declaration_work (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 form_code TEXT NOT NULL CHECK(length(form_code) BETWEEN 1 AND 20), title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 140),
 report_period TEXT NOT NULL CHECK(length(report_period) BETWEEN 4 AND 7), variant TEXT NOT NULL CHECK(length(variant) BETWEEN 1 AND 40),
 work_month TEXT NOT NULL CHECK(length(work_month)=7), due_date TEXT NOT NULL CHECK(length(due_date)=10),
 state TEXT NOT NULL CHECK(state IN ('planned','prepared','submitted','accepted','rejected','not_required')),
 declaration_doc TEXT, receipt_doc TEXT, index_ref TEXT, note TEXT NOT NULL CHECK(length(note) BETWEEN 1 AND 240),
 revision TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,form_code,report_period,variant),
 CHECK(receipt_doc IS NULL OR receipt_doc<>declaration_doc),
 CHECK(state NOT IN ('prepared','submitted','accepted','rejected') OR declaration_doc IS NOT NULL),
 CHECK(state NOT IN ('submitted','accepted','rejected') OR index_ref IS NOT NULL),
 CHECK(state NOT IN ('accepted','rejected') OR receipt_doc IS NOT NULL)
);
CREATE TABLE declaration_history (
 id TEXT PRIMARY KEY, record_id TEXT NOT NULL REFERENCES declaration_work(id), state TEXT NOT NULL, due_date TEXT NOT NULL,
 declaration_doc TEXT, receipt_doc TEXT, index_ref TEXT, note TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX declaration_scope ON declaration_work(workspace_id,client_id,work_month,due_date);
CREATE INDEX declaration_history_scope ON declaration_history(record_id,created_at,id);
CREATE TRIGGER declaration_guard_insert BEFORE INSERT ON declaration_work WHEN NEW.state<>'planned' OR NEW.declaration_doc IS NOT NULL OR NEW.receipt_doc IS NOT NULL OR NEW.index_ref IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM declaration_work WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND work_month=NEW.work_month)>=50
BEGIN SELECT RAISE(ABORT,'declaration_guard'); END;
CREATE TRIGGER declaration_guard_update BEFORE UPDATE ON declaration_work WHEN NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.form_code<>OLD.form_code OR NEW.title<>OLD.title OR NEW.report_period<>OLD.report_period OR NEW.variant<>OLD.variant OR NEW.work_month<>OLD.work_month OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 OR (OLD.state<>'planned' AND NEW.due_date<>OLD.due_date)
 OR NOT ((OLD.state='planned' AND NEW.state IN ('planned','prepared','not_required')) OR (OLD.state='prepared' AND NEW.state IN ('prepared','submitted','not_required')) OR (OLD.state='submitted' AND NEW.state IN ('accepted','rejected')) OR (OLD.state='rejected' AND NEW.state='prepared'))
 OR (NEW.state IN ('submitted','accepted','rejected') AND NEW.declaration_doc IS NOT OLD.declaration_doc)
 OR (NEW.state IN ('accepted','rejected') AND NEW.index_ref IS NOT OLD.index_ref)
 OR (NEW.declaration_doc IS NOT NULL AND NOT EXISTS(SELECT 1 FROM documents WHERE id=NEW.declaration_doc AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND kind='other' AND status<>'rejected'))
 OR (NEW.receipt_doc IS NOT NULL AND NOT EXISTS(SELECT 1 FROM documents WHERE id=NEW.receipt_doc AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND kind='other' AND status<>'rejected'))
 OR (SELECT count(*) FROM declaration_history WHERE record_id=OLD.id)>=30
BEGIN SELECT RAISE(ABORT,'declaration_guard'); END;
CREATE TRIGGER declaration_history_insert AFTER INSERT ON declaration_work BEGIN
 INSERT INTO declaration_history(id,record_id,state,due_date,declaration_doc,receipt_doc,index_ref,note) VALUES(NEW.revision,NEW.id,NEW.state,NEW.due_date,NEW.declaration_doc,NEW.receipt_doc,NEW.index_ref,NEW.note);
END;
CREATE TRIGGER declaration_history_update AFTER UPDATE ON declaration_work BEGIN
 INSERT INTO declaration_history(id,record_id,state,due_date,declaration_doc,receipt_doc,index_ref,note) VALUES(NEW.revision,NEW.id,NEW.state,NEW.due_date,NEW.declaration_doc,NEW.receipt_doc,NEW.index_ref,NEW.note);
END;
CREATE TRIGGER declaration_no_delete BEFORE DELETE ON declaration_work BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
CREATE TRIGGER declaration_history_no_update BEFORE UPDATE ON declaration_history BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
CREATE TRIGGER declaration_history_no_delete BEFORE DELETE ON declaration_history BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
