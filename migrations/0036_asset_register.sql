CREATE TABLE work_assets (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 code TEXT NOT NULL, code_key TEXT NOT NULL, name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 120),
 kind TEXT NOT NULL CHECK(kind IN ('vehicle','equipment','property','other')),
 acquired_date TEXT CHECK(acquired_date IS NULL OR length(acquired_date)=10),
 declared_value INTEGER CHECK(declared_value IS NULL OR (typeof(declared_value)='integer' AND declared_value BETWEEN 0 AND 9999999999)),
 location TEXT, plate TEXT, reference TEXT, revision TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT,
 UNIQUE(workspace_id,client_id,code_key), CHECK(kind='vehicle' OR plate IS NULL)
);
CREATE TABLE asset_deadlines (
 id TEXT PRIMARY KEY, asset_id TEXT NOT NULL REFERENCES work_assets(id), kind TEXT NOT NULL CHECK(kind IN ('itp','rca','taximeter','taxi_permit','road','service','warranty','inspection','other')),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120), title_key TEXT NOT NULL, due_date TEXT NOT NULL CHECK(length(due_date)=10),
 status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','done','cancelled')), outcome_date TEXT, outcome_note TEXT, odometer INTEGER,
 revision TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CHECK((status='open' AND outcome_date IS NULL AND outcome_note IS NULL AND odometer IS NULL) OR (status!='open' AND outcome_date IS NOT NULL AND outcome_note IS NOT NULL)),
 CHECK(odometer IS NULL OR (typeof(odometer)='integer' AND odometer BETWEEN 0 AND 9999999 AND status='done'))
);
CREATE UNIQUE INDEX asset_deadline_open_unique ON asset_deadlines(asset_id,kind,title_key) WHERE status='open';
CREATE INDEX asset_deadline_scope ON asset_deadlines(asset_id,status,due_date);
CREATE TRIGGER work_asset_scope BEFORE INSERT ON work_assets WHEN NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM work_assets WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=100
BEGIN SELECT RAISE(ABORT,'asset_guard'); END;
CREATE TRIGGER work_asset_update BEFORE UPDATE ON work_assets WHEN OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.code<>OLD.code OR NEW.code_key<>OLD.code_key OR NEW.kind<>OLD.kind OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 OR (NEW.archived_at IS NOT NULL AND EXISTS(SELECT 1 FROM asset_deadlines WHERE asset_id=OLD.id AND status='open'))
BEGIN SELECT RAISE(ABORT,'asset_guard'); END;
CREATE TRIGGER asset_deadline_insert BEFORE INSERT ON asset_deadlines WHEN NEW.status<>'open'
 OR NOT EXISTS(SELECT 1 FROM work_assets a WHERE a.id=NEW.asset_id AND a.archived_at IS NULL AND (a.kind='vehicle' OR NEW.kind NOT IN ('itp','rca','taximeter','taxi_permit','road')))
 OR (SELECT count(*) FROM asset_deadlines WHERE asset_id=NEW.asset_id)>=100
BEGIN SELECT RAISE(ABORT,'asset_guard'); END;
CREATE TRIGGER asset_deadline_update BEFORE UPDATE ON asset_deadlines WHEN OLD.status<>'open' OR NEW.status='open' OR NEW.id<>OLD.id OR NEW.asset_id<>OLD.asset_id OR NEW.kind<>OLD.kind OR NEW.title<>OLD.title OR NEW.title_key<>OLD.title_key OR NEW.due_date<>OLD.due_date OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 OR NOT EXISTS(SELECT 1 FROM work_assets WHERE id=NEW.asset_id AND archived_at IS NULL AND (kind='vehicle' OR NEW.odometer IS NULL))
BEGIN SELECT RAISE(ABORT,'asset_guard'); END;
CREATE TRIGGER asset_deadline_insert_revision AFTER INSERT ON asset_deadlines BEGIN UPDATE work_assets SET revision=NEW.revision WHERE id=NEW.asset_id; END;
CREATE TRIGGER asset_deadline_update_revision AFTER UPDATE ON asset_deadlines BEGIN UPDATE work_assets SET revision=NEW.revision WHERE id=NEW.asset_id; END;
CREATE TRIGGER asset_deadline_no_delete BEFORE DELETE ON asset_deadlines BEGIN SELECT RAISE(ABORT,'asset_immutable'); END;
CREATE TRIGGER work_asset_no_delete BEFORE DELETE ON work_assets BEGIN SELECT RAISE(ABORT,'asset_immutable'); END;
