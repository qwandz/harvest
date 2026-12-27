-- FTS5 external-content index: no duplicate copy of original OCR text or JSON.
-- Keep synchronized from authoritative documents table; workspace predicate is also
-- enforced by the API. On backup, retain the original documents table and rebuild.
CREATE VIRTUAL TABLE document_archive_fts USING fts5(
 workspace_id, name, raw_text, data,
 content='documents', content_rowid='rowid',
 tokenize='unicode61 remove_diacritics 2'
);
INSERT INTO document_archive_fts(document_archive_fts) VALUES('rebuild');
CREATE TRIGGER archive_documents_insert AFTER INSERT ON documents BEGIN
 INSERT INTO document_archive_fts(rowid,workspace_id,name,raw_text,data)
 VALUES(new.rowid,new.workspace_id,new.name,new.raw_text,new.data);
END;
CREATE TRIGGER archive_documents_delete AFTER DELETE ON documents BEGIN
 INSERT INTO document_archive_fts(document_archive_fts,rowid,workspace_id,name,raw_text,data)
 VALUES('delete',old.rowid,old.workspace_id,old.name,old.raw_text,old.data);
END;
CREATE TRIGGER archive_documents_update AFTER UPDATE OF workspace_id,name,raw_text,data ON documents BEGIN
 INSERT INTO document_archive_fts(document_archive_fts,rowid,workspace_id,name,raw_text,data)
 VALUES('delete',old.rowid,old.workspace_id,old.name,old.raw_text,old.data);
 INSERT INTO document_archive_fts(rowid,workspace_id,name,raw_text,data)
 VALUES(new.rowid,new.workspace_id,new.name,new.raw_text,new.data);
END;
CREATE INDEX archive_recent ON documents(workspace_id,created_at DESC,id DESC);
CREATE INDEX archive_client_recent ON documents(workspace_id,client_id,created_at DESC,id DESC);
