CREATE INDEX declaration_history_receipts ON declaration_history(receipt_doc);
CREATE TABLE declaration_followup (
 revision TEXT PRIMARY KEY NOT NULL REFERENCES declaration_history(id),
 record_id TEXT NOT NULL REFERENCES declaration_work(id),
 parent_id TEXT REFERENCES declaration_work(id),
 internal_due TEXT,
 reason TEXT NOT NULL CHECK(length(reason) BETWEEN 1 AND 240),
 actor TEXT NOT NULL REFERENCES users(id),
 CHECK((parent_id IS NULL AND internal_due IS NOT NULL) OR (parent_id IS NOT NULL AND internal_due IS NULL))
);
CREATE INDEX declaration_followup_record ON declaration_followup(record_id);
CREATE TRIGGER declaration_followup_guard BEFORE INSERT ON declaration_followup
WHEN NOT EXISTS(SELECT 1 FROM declaration_work r JOIN users u ON u.workspace_id=r.workspace_id
 WHERE r.id=NEW.record_id AND r.revision=NEW.revision AND u.id=NEW.actor AND u.role='accountant'
 AND ((NEW.parent_id IS NULL AND r.state='rejected') OR
 (r.state='planned' AND r.id=r.revision AND EXISTS(SELECT 1 FROM declaration_work p
 WHERE p.id=NEW.parent_id AND p.state='accepted' AND p.client_id=r.client_id
 AND p.workspace_id=r.workspace_id AND p.report_period=r.report_period
 AND (r.form_code=p.form_code OR (p.form_code='D100' AND r.form_code='D710'))))))
BEGIN SELECT RAISE(ABORT,'declaration_guard'); END;
CREATE TRIGGER declaration_followup_update BEFORE UPDATE ON declaration_followup
BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
CREATE TRIGGER declaration_followup_delete BEFORE DELETE ON declaration_followup
BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
