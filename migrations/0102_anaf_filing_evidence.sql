-- Local, human-reported filing chain; no official status, transmission, signature,
-- public receipt retrieval, or mutation of existing declaration records.
CREATE TABLE anaf_filing_packets (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 cui TEXT NOT NULL, seed TEXT NOT NULL CHECK(json_valid(seed) AND json_type(seed)='object' AND length(seed)<=5000),
 source_doc TEXT NOT NULL REFERENCES documents(id), created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL,
 UNIQUE(workspace_id,client_id,source_doc)
);
CREATE INDEX anaf_filing_packets_scope ON anaf_filing_packets(workspace_id,client_id,created_at DESC,id);
CREATE TABLE anaf_filing_events (
 id TEXT PRIMARY KEY, packet_id TEXT NOT NULL REFERENCES anaf_filing_packets(id), workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 seq INTEGER NOT NULL CHECK(seq BETWEEN 1 AND 20), event TEXT NOT NULL CHECK(json_valid(event) AND json_type(event)='object' AND length(event)<=10000),
 external_index TEXT CHECK(external_index IS NULL OR (length(external_index) BETWEEN 1 AND 32 AND external_index NOT GLOB '*[^0-9]*')),
 created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL, UNIQUE(packet_id,seq), UNIQUE(workspace_id,client_id,external_index)
);
CREATE TABLE anaf_filing_artifacts (
 packet_id TEXT NOT NULL REFERENCES anaf_filing_packets(id), workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 document_id TEXT NOT NULL REFERENCES documents(id), sha256 TEXT NOT NULL CHECK(length(sha256)=64 AND sha256 NOT GLOB '*[^0-9a-f]*'),
 length INTEGER NOT NULL CHECK(length BETWEEN 1 AND 8388608), db_stamp TEXT NOT NULL CHECK(json_valid(db_stamp) AND length(db_stamp)<=4096),
 head_stamp TEXT NOT NULL CHECK(json_valid(head_stamp) AND length(head_stamp)<=1024),
 PRIMARY KEY(packet_id,document_id), UNIQUE(workspace_id,client_id,document_id), UNIQUE(workspace_id,client_id,sha256)
);
CREATE TRIGGER anaf_filing_packet_guard BEFORE INSERT ON anaf_filing_packets WHEN
 NOT EXISTS(SELECT 1 FROM users u JOIN workspaces w ON w.id=u.workspace_id JOIN clients c ON c.workspace_id=w.id AND c.id=NEW.client_id JOIN documents d ON d.id=NEW.source_doc AND d.client_id=c.id AND d.workspace_id=w.id
 WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=u.id) AND w.access_mode IN ('pilot','private') AND c.cui=NEW.cui AND d.kind='other' AND d.status<>'rejected' AND d.source='upload' AND d.uploader=u.id)
 OR (SELECT count(*) FROM anaf_filing_packets WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=25
 OR (SELECT count(*) FROM anaf_filing_packets WHERE workspace_id=NEW.workspace_id)>=500
 BEGIN SELECT RAISE(ABORT,'anaf_filing_guard'); END;
CREATE TRIGGER anaf_filing_event_guard BEFORE INSERT ON anaf_filing_events WHEN
 NOT EXISTS(SELECT 1 FROM users u JOIN anaf_filing_packets p ON p.id=NEW.packet_id AND p.workspace_id=u.workspace_id JOIN clients c ON c.id=p.client_id AND c.workspace_id=p.workspace_id JOIN workspaces w ON w.id=u.workspace_id
 WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=u.id) AND w.access_mode IN ('pilot','private') AND c.id=NEW.client_id AND p.client_id=c.id AND c.cui=p.cui)
 OR NEW.seq<>(SELECT coalesce(max(seq),0)+1 FROM anaf_filing_events WHERE packet_id=NEW.packet_id)
 BEGIN SELECT RAISE(ABORT,'anaf_filing_guard'); END;
CREATE TRIGGER anaf_filing_artifact_guard BEFORE INSERT ON anaf_filing_artifacts WHEN
 NOT EXISTS(SELECT 1 FROM anaf_filing_packets p JOIN documents d ON d.workspace_id=p.workspace_id AND d.client_id=p.client_id AND d.id=NEW.document_id
 WHERE p.id=NEW.packet_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND d.kind='other' AND d.source='upload' AND d.status<>'rejected' AND d.sha256=NEW.sha256)
 OR (SELECT count(*) FROM anaf_filing_artifacts WHERE packet_id=NEW.packet_id)>=6
 OR (SELECT coalesce(sum(length),0)+NEW.length FROM anaf_filing_artifacts WHERE packet_id=NEW.packet_id)>16777216
 BEGIN SELECT RAISE(ABORT,'anaf_filing_guard'); END;
CREATE TRIGGER anaf_filing_packets_no_update BEFORE UPDATE ON anaf_filing_packets BEGIN SELECT RAISE(ABORT,'anaf_filing_immutable'); END;
CREATE TRIGGER anaf_filing_packets_no_delete BEFORE DELETE ON anaf_filing_packets BEGIN SELECT RAISE(ABORT,'anaf_filing_immutable'); END;
CREATE TRIGGER anaf_filing_events_no_update BEFORE UPDATE ON anaf_filing_events BEGIN SELECT RAISE(ABORT,'anaf_filing_immutable'); END;
CREATE TRIGGER anaf_filing_events_no_delete BEFORE DELETE ON anaf_filing_events BEGIN SELECT RAISE(ABORT,'anaf_filing_immutable'); END;
CREATE TRIGGER anaf_filing_artifacts_no_update BEFORE UPDATE ON anaf_filing_artifacts BEGIN SELECT RAISE(ABORT,'anaf_filing_immutable'); END;
CREATE TRIGGER anaf_filing_artifacts_no_delete BEFORE DELETE ON anaf_filing_artifacts BEGIN SELECT RAISE(ABORT,'anaf_filing_immutable'); END;
