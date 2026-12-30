-- Preliminary OCR is a separate, replaceable suggestion cache. Neither the
-- document's accounting fields nor its status are changed by background reads.
CREATE TABLE document_ocr_previews(
 document_id TEXT PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 source_sha TEXT NOT NULL CHECK(length(source_sha)=64),
 kind TEXT NOT NULL CHECK(kind IN ('invoice','receipt','z')),
 engine TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('processing','ready','unreadable')),
 attempts INTEGER NOT NULL CHECK(attempts BETWEEN 1 AND 3),
 lease TEXT, lease_actor TEXT REFERENCES users(id), lease_session TEXT, lease_until INTEGER,
 raw_text TEXT CHECK(raw_text IS NULL OR length(raw_text)<=100000),
 finished_at TEXT,
 CHECK((state='processing' AND lease IS NOT NULL AND lease_actor IS NOT NULL AND lease_session IS NOT NULL AND lease_until IS NOT NULL AND raw_text IS NULL AND finished_at IS NULL)
 OR (state IN ('ready','unreadable') AND lease IS NULL AND lease_actor IS NULL AND lease_session IS NULL AND lease_until IS NULL AND finished_at IS NOT NULL AND ((state='ready' AND raw_text IS NOT NULL AND length(raw_text)>0) OR (state='unreadable' AND raw_text IS NULL))))
);
CREATE INDEX document_ocr_preview_lease ON document_ocr_previews(workspace_id,state,lease_until);
