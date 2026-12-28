-- Dedicated inbound-only quarantine. No sender, subject or message identifier is indexed.
CREATE TABLE mail_forward_addresses (
 workspace_id TEXT PRIMARY KEY,token TEXT NOT NULL UNIQUE CHECK(length(token)=32 AND token NOT GLOB '*[^0-9a-f]*'),
 base_sha256 TEXT NOT NULL CHECK(length(base_sha256)=64),revision TEXT NOT NULL,
 active INTEGER NOT NULL CHECK(active IN (0,1)),changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE mail_forward_items (
 id TEXT PRIMARY KEY,workspace_id TEXT NOT NULL,address_revision TEXT NOT NULL,
 source_sha256 TEXT NOT NULL CHECK(length(source_sha256)=64 AND source_sha256 NOT GLOB '*[^0-9a-f]*'),
 size_bytes INTEGER NOT NULL CHECK(size_bytes BETWEEN 1 AND 8388608),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','ready','discarding')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,source_sha256)
);
CREATE INDEX mail_forward_items_scope ON mail_forward_items(workspace_id,id);
-- Fixed one row per cabinet and one global row, reset on UTC date change.
CREATE TABLE mail_forward_daily (
 scope TEXT PRIMARY KEY,day TEXT NOT NULL,messages INTEGER NOT NULL,bytes INTEGER NOT NULL
);
CREATE TRIGGER mail_forward_quota BEFORE INSERT ON mail_forward_items WHEN
 NEW.state<>'pending' OR NOT EXISTS(SELECT 1 FROM mail_forward_addresses a JOIN workspaces w ON w.id=a.workspace_id WHERE a.workspace_id=NEW.workspace_id AND a.revision=NEW.address_revision AND a.active=1 AND w.access_mode<>'pilot')
 OR (SELECT count(*) FROM mail_forward_items WHERE workspace_id=NEW.workspace_id)>=25
 OR coalesce((SELECT sum(size_bytes+28) FROM mail_forward_items WHERE workspace_id=NEW.workspace_id),0)+NEW.size_bytes+28>67108864
 OR (SELECT count(*) FROM mail_forward_items)>=250
 OR coalesce((SELECT sum(size_bytes+28) FROM mail_forward_items),0)+NEW.size_bytes+28>268435456
 OR coalesce((SELECT messages FROM mail_forward_daily WHERE scope='w:'||NEW.workspace_id AND day=date('now')),0)>=20
 OR coalesce((SELECT bytes FROM mail_forward_daily WHERE scope='w:'||NEW.workspace_id AND day=date('now')),0)+NEW.size_bytes>33554432
 OR coalesce((SELECT messages FROM mail_forward_daily WHERE scope='global' AND day=date('now')),0)>=100
 OR coalesce((SELECT bytes FROM mail_forward_daily WHERE scope='global' AND day=date('now')),0)+NEW.size_bytes>134217728
 BEGIN SELECT RAISE(ABORT,'mail_forward_quota'); END;
CREATE TRIGGER mail_forward_meter AFTER INSERT ON mail_forward_items BEGIN
 INSERT INTO mail_forward_daily(scope,day,messages,bytes) VALUES('w:'||NEW.workspace_id,date('now'),1,NEW.size_bytes)
 ON CONFLICT(scope) DO UPDATE SET day=excluded.day,messages=CASE WHEN day=excluded.day THEN messages+1 ELSE 1 END,bytes=CASE WHEN day=excluded.day THEN bytes+excluded.bytes ELSE excluded.bytes END;
 INSERT INTO mail_forward_daily(scope,day,messages,bytes) VALUES('global',date('now'),1,NEW.size_bytes)
 ON CONFLICT(scope) DO UPDATE SET day=excluded.day,messages=CASE WHEN day=excluded.day THEN messages+1 ELSE 1 END,bytes=CASE WHEN day=excluded.day THEN bytes+excluded.bytes ELSE excluded.bytes END;
END;
CREATE TRIGGER mail_forward_item_guard BEFORE UPDATE ON mail_forward_items WHEN
 NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.address_revision<>OLD.address_revision OR NEW.source_sha256<>OLD.source_sha256 OR NEW.size_bytes<>OLD.size_bytes OR NEW.created_at<>OLD.created_at
 OR NOT ((OLD.state='pending' AND NEW.state IN ('ready','discarding')) OR (OLD.state='ready' AND NEW.state='discarding'))
 BEGIN SELECT RAISE(ABORT,'mail_forward_immutable'); END;
