-- A hash of the exact uncompressed UBL member links evidence, never a fiscal number alone.
CREATE TABLE anaf_invoice_origins(
 document_id TEXT PRIMARY KEY NOT NULL REFERENCES documents(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 xml_sha256 TEXT NOT NULL CHECK(length(xml_sha256)=64 AND xml_sha256 NOT GLOB '*[^a-f0-9]*'),
 direction TEXT NOT NULL CHECK(direction IN ('received','sent')),
 download_id TEXT NOT NULL,upload_id TEXT,
 UNIQUE(workspace_id,client_id,download_id)
);
CREATE INDEX anaf_origin_match ON anaf_invoice_origins(workspace_id,client_id,xml_sha256);
CREATE TRIGGER anaf_origin_scope BEFORE INSERT ON anaf_invoice_origins
WHEN NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=NEW.document_id AND d.client_id=NEW.client_id AND d.workspace_id=NEW.workspace_id
 AND d.anaf_id=NEW.download_id AND d.source='anaf' AND d.kind='invoice' AND d.mime='application/zip')
BEGIN SELECT RAISE(ABORT,'anaf_origin_scope'); END;
CREATE TRIGGER anaf_origin_immutable BEFORE UPDATE ON anaf_invoice_origins
BEGIN SELECT RAISE(ABORT,'anaf_origin_immutable'); END;
CREATE TRIGGER anaf_origin_retained BEFORE DELETE ON anaf_invoice_origins
BEGIN SELECT RAISE(ABORT,'anaf_origin_retained'); END;
CREATE VIEW invoice_origin_pairs AS
 SELECT a.*,p.document_id AS mail_id FROM anaf_invoice_origins a
 JOIN mail_intake_provenance p ON p.workspace_id=a.workspace_id AND p.client_id=a.client_id
 AND p.part_mime='application/xml' AND p.attachment_sha256=a.xml_sha256
 JOIN documents d ON d.workspace_id=p.workspace_id AND d.client_id=p.client_id AND d.id=p.document_id
 AND d.kind='invoice' AND d.mime=p.part_mime AND d.sha256=p.attachment_sha256;
CREATE TRIGGER invoice_origin_one_approval BEFORE UPDATE OF status ON documents
WHEN NEW.kind='invoice' AND NEW.status IN ('approved','exported') AND EXISTS(
 SELECT 1 FROM invoice_origin_pairs p JOIN documents other
 ON other.workspace_id=p.workspace_id AND other.client_id=p.client_id AND other.id<>NEW.id AND other.id IN(p.document_id,p.mail_id)
 WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND NEW.id IN(p.document_id,p.mail_id)
 AND other.status IN ('approved','exported'))
BEGIN SELECT RAISE(ABORT,'invoice_origin_already_approved'); END;
CREATE TRIGGER documents_lifecycle_anaf_origin_guard BEFORE DELETE ON documents
WHEN EXISTS(SELECT 1 FROM "anaf_invoice_origins" a WHERE a."document_id"=OLD.id)
BEGIN SELECT RAISE(ABORT,'document_lifecycle_linked_or_protected'); END;
