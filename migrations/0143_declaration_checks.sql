-- What ANAF's own program said about one exact file, as recorded by the accountant. Append only.
CREATE TABLE declaration_checks(
 id TEXT PRIMARY KEY NOT NULL,
 record_id TEXT NOT NULL REFERENCES declaration_work(id),
 doc_id TEXT NOT NULL REFERENCES documents(id),
 sha256 TEXT NOT NULL,
 tool TEXT NOT NULL CHECK(tool='DUKIntegrator'),
 version TEXT NOT NULL CHECK(length(trim(version)) BETWEEN 1 AND 40),
 outcome TEXT NOT NULL CHECK(outcome IN ('ok','errors')),
 findings TEXT NOT NULL DEFAULT '' CHECK(length(findings)<=2000 AND (outcome='ok' OR length(trim(findings))>0)),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX declaration_checks_record ON declaration_checks(record_id,doc_id);
CREATE TRIGGER declaration_checks_guard BEFORE INSERT ON declaration_checks
WHEN NOT EXISTS(SELECT 1 FROM declaration_work r JOIN documents d ON d.id=r.declaration_doc WHERE r.id=NEW.record_id AND r.state='prepared' AND d.id=NEW.doc_id AND d.sha256=NEW.sha256)
BEGIN SELECT RAISE(ABORT,'declaration_check_guard'); END;
CREATE TRIGGER declaration_checks_no_update BEFORE UPDATE ON declaration_checks BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
CREATE TRIGGER declaration_checks_no_delete BEFORE DELETE ON declaration_checks BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
-- The latest result decides; a replaced file starts without a result.
CREATE TRIGGER declaration_checks_block BEFORE UPDATE OF state ON declaration_work
WHEN NEW.state='submitted' AND (SELECT outcome FROM declaration_checks WHERE record_id=OLD.id AND doc_id=OLD.declaration_doc ORDER BY rowid DESC LIMIT 1)='errors'
BEGIN SELECT RAISE(ABORT,'declaration_check_errors'); END;
CREATE INDEX declaration_checks_document ON declaration_checks(doc_id);
CREATE TRIGGER documents_lifecycle_declaration_check_guard BEFORE DELETE ON documents
WHEN EXISTS(SELECT 1 FROM "declaration_checks" a WHERE a."doc_id"=OLD.id)
BEGIN SELECT RAISE(ABORT,'document_lifecycle_linked_or_protected'); END;
