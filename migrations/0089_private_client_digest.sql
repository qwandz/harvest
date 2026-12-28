-- Private selected monthly metadata digest: no hub publish/send/ACK/payment actions.
CREATE TABLE private_client_digest(
 id TEXT NOT NULL,
 revision INTEGER NOT NULL CHECK(typeof(revision)='integer' AND revision BETWEEN 1 AND 50),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
 client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
 period TEXT NOT NULL CHECK(length(period)=7),
 selection_json TEXT NOT NULL CHECK(json_valid(selection_json) AND json_type(selection_json)='array' AND json_array_length(selection_json) BETWEEN 1 AND 20 AND length(selection_json)<=2000),
 snapshot_json TEXT NOT NULL CHECK(json_valid(snapshot_json) AND json_type(snapshot_json)='object' AND length(snapshot_json)<=18000),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64 AND source_hash NOT GLOB '*[^a-f0-9]*'),
 bullets_json TEXT NOT NULL CHECK(json_valid(bullets_json) AND json_type(bullets_json)='array' AND json_array_length(bullets_json) BETWEEN 1 AND 8 AND length(bullets_json)<=7000),
 note TEXT NOT NULL CHECK(length(note)<=300),
 created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(id,revision)
);
CREATE INDEX private_client_digest_scope ON private_client_digest(workspace_id,client_id,id,revision);
CREATE UNIQUE INDEX private_client_digest_month ON private_client_digest(workspace_id,client_id,period) WHERE revision=1;
CREATE TRIGGER private_client_digest_guard BEFORE INSERT ON private_client_digest
 WHEN NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR EXISTS(SELECT 1 FROM private_client_digest r WHERE r.id=NEW.id AND (r.workspace_id<>NEW.workspace_id OR r.client_id<>NEW.client_id OR r.period<>NEW.period))
 OR NEW.revision<>COALESCE((SELECT MAX(r.revision)+1 FROM private_client_digest r WHERE r.id=NEW.id),1)
 BEGIN SELECT RAISE(ABORT,'private_client_digest_guard'); END;
CREATE TRIGGER private_client_digest_immutable_update BEFORE UPDATE ON private_client_digest
 BEGIN SELECT RAISE(ABORT,'private_client_digest_immutable'); END;
CREATE TRIGGER private_client_digest_immutable_delete BEFORE DELETE ON private_client_digest
 WHEN EXISTS(SELECT 1 FROM clients c WHERE c.id=OLD.client_id AND c.workspace_id=OLD.workspace_id)
 BEGIN SELECT RAISE(ABORT,'private_client_digest_immutable'); END;
