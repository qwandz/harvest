CREATE TABLE activity_tariff_profiles(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 name TEXT NOT NULL CHECK(length(name) BETWEEN 1 AND 100),
 period_from TEXT NOT NULL CHECK(length(period_from)=7 AND date(period_from||'-01','+0 days')=period_from||'-01'),
 period_to TEXT NOT NULL CHECK(length(period_to)=7 AND date(period_to||'-01','+0 days')=period_to||'-01' AND period_to>=period_from),
 currency TEXT NOT NULL DEFAULT 'RON' CHECK(currency='RON'),fixed_minor INTEGER NOT NULL CHECK(fixed_minor BETWEEN 0 AND 9999999999),
 rates TEXT NOT NULL CHECK(json_valid(rates) AND length(rates)<=2048),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','archived')),
 created_by TEXT NOT NULL,changed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX activity_tariff_profile_period ON activity_tariff_profiles(workspace_id,client_id,state,period_from,period_to);
CREATE INDEX activity_tariff_profile_list ON activity_tariff_profiles(workspace_id,client_id,created_at DESC,id);
CREATE TABLE activity_tariff_profile_versions(
 record_id TEXT NOT NULL REFERENCES activity_tariff_profiles(id),version INTEGER NOT NULL,name TEXT NOT NULL,period_from TEXT NOT NULL,period_to TEXT NOT NULL,currency TEXT NOT NULL,fixed_minor INTEGER NOT NULL,rates TEXT NOT NULL,state TEXT NOT NULL,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TRIGGER activity_tariff_profile_initial BEFORE INSERT ON activity_tariff_profiles WHEN NEW.version<>1 OR NEW.state<>'active'
 OR EXISTS(SELECT 1 FROM activity_tariff_profiles p WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.state='active' AND p.period_from<=NEW.period_to AND p.period_to>=NEW.period_from)
 BEGIN SELECT RAISE(ABORT,'activity_tariff_profile_guard'); END;
CREATE TRIGGER activity_tariff_profile_guard BEFORE UPDATE ON activity_tariff_profiles WHEN OLD.state='archived' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 OR (NEW.state='active' AND EXISTS(SELECT 1 FROM activity_tariff_profiles p WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.state='active' AND p.id<>NEW.id AND p.period_from<=NEW.period_to AND p.period_to>=NEW.period_from))
 BEGIN SELECT RAISE(ABORT,'activity_tariff_profile_guard'); END;
CREATE TRIGGER activity_tariff_profile_insert AFTER INSERT ON activity_tariff_profiles BEGIN
 INSERT INTO activity_tariff_profile_versions(record_id,version,name,period_from,period_to,currency,fixed_minor,rates,state,changed_by) VALUES(NEW.id,NEW.version,NEW.name,NEW.period_from,NEW.period_to,NEW.currency,NEW.fixed_minor,NEW.rates,NEW.state,NEW.changed_by); END;
CREATE TRIGGER activity_tariff_profile_version AFTER UPDATE ON activity_tariff_profiles BEGIN
 INSERT INTO activity_tariff_profile_versions(record_id,version,name,period_from,period_to,currency,fixed_minor,rates,state,changed_by) VALUES(NEW.id,NEW.version,NEW.name,NEW.period_from,NEW.period_to,NEW.currency,NEW.fixed_minor,NEW.rates,NEW.state,NEW.changed_by); END;
CREATE TRIGGER activity_tariff_profile_no_delete BEFORE DELETE ON activity_tariff_profiles BEGIN SELECT RAISE(ABORT,'activity_tariff_profile_immutable'); END;
CREATE TRIGGER activity_tariff_profile_history_insert BEFORE INSERT ON activity_tariff_profile_versions WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM activity_tariff_profile_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM activity_tariff_profiles r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.name=NEW.name AND r.period_from=NEW.period_from AND r.period_to=NEW.period_to AND r.currency=NEW.currency AND r.fixed_minor=NEW.fixed_minor AND r.rates=NEW.rates AND r.state=NEW.state AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'activity_tariff_profile_immutable'); END;
CREATE TRIGGER activity_tariff_profile_history_update BEFORE UPDATE ON activity_tariff_profile_versions BEGIN SELECT RAISE(ABORT,'activity_tariff_profile_immutable'); END;
CREATE TRIGGER activity_tariff_profile_history_delete BEFORE DELETE ON activity_tariff_profile_versions BEGIN SELECT RAISE(ABORT,'activity_tariff_profile_immutable'); END;

CREATE TABLE activity_tariff_annexes(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL,
 period TEXT NOT NULL CHECK(length(period)=7 AND date(period||'-01','+0 days')=period||'-01'),
 profile_id TEXT NOT NULL REFERENCES activity_tariff_profiles(id),profile_version INTEGER NOT NULL CHECK(profile_version BETWEEN 1 AND 50),
 source_hash TEXT NOT NULL CHECK(length(source_hash)=64),snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=16000),
 version INTEGER NOT NULL DEFAULT 1 CHECK(version BETWEEN 1 AND 50),state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','reviewed','acknowledged','cancelled')),reason TEXT,
 created_by TEXT NOT NULL,changed_by TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,client_id,period)
);
CREATE INDEX activity_tariff_annex_list ON activity_tariff_annexes(workspace_id,client_id,period,created_at DESC,id);
CREATE TABLE activity_tariff_annex_versions(
 record_id TEXT NOT NULL REFERENCES activity_tariff_annexes(id),version INTEGER NOT NULL,profile_id TEXT NOT NULL,profile_version INTEGER NOT NULL,source_hash TEXT NOT NULL,snapshot TEXT NOT NULL,state TEXT NOT NULL,reason TEXT,changed_by TEXT NOT NULL,changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(record_id,version)
);
CREATE TRIGGER activity_tariff_annex_initial BEFORE INSERT ON activity_tariff_annexes WHEN NEW.version<>1 OR NEW.state<>'pending'
 OR NOT EXISTS(SELECT 1 FROM activity_tariff_profiles p WHERE p.id=NEW.profile_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.version=NEW.profile_version AND p.state='active' AND p.period_from<=NEW.period AND p.period_to>=NEW.period)
 BEGIN SELECT RAISE(ABORT,'activity_tariff_annex_guard'); END;
CREATE TRIGGER activity_tariff_annex_guard BEFORE UPDATE ON activity_tariff_annexes WHEN OLD.state='cancelled' OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.period<>OLD.period OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.version<>OLD.version+1
 OR ((NEW.profile_id<>OLD.profile_id OR NEW.profile_version<>OLD.profile_version OR NEW.snapshot<>OLD.snapshot OR NEW.source_hash<>OLD.source_hash) AND NOT EXISTS(SELECT 1 FROM activity_tariff_profiles p WHERE p.id=NEW.profile_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.version=NEW.profile_version AND p.state='active' AND p.period_from<=NEW.period AND p.period_to>=NEW.period))
 BEGIN SELECT RAISE(ABORT,'activity_tariff_annex_guard'); END;
CREATE TRIGGER activity_tariff_annex_insert AFTER INSERT ON activity_tariff_annexes BEGIN
 INSERT INTO activity_tariff_annex_versions(record_id,version,profile_id,profile_version,source_hash,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.profile_id,NEW.profile_version,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER activity_tariff_annex_version AFTER UPDATE ON activity_tariff_annexes BEGIN
 INSERT INTO activity_tariff_annex_versions(record_id,version,profile_id,profile_version,source_hash,snapshot,state,reason,changed_by) VALUES(NEW.id,NEW.version,NEW.profile_id,NEW.profile_version,NEW.source_hash,NEW.snapshot,NEW.state,NEW.reason,NEW.changed_by); END;
CREATE TRIGGER activity_tariff_annex_no_delete BEFORE DELETE ON activity_tariff_annexes BEGIN SELECT RAISE(ABORT,'activity_tariff_annex_immutable'); END;
CREATE TRIGGER activity_tariff_annex_history_insert BEFORE INSERT ON activity_tariff_annex_versions WHEN NEW.version<>coalesce((SELECT max(version)+1 FROM activity_tariff_annex_versions WHERE record_id=NEW.record_id),1)
 OR NOT EXISTS(SELECT 1 FROM activity_tariff_annexes r WHERE r.id=NEW.record_id AND r.version=NEW.version AND r.profile_id=NEW.profile_id AND r.profile_version=NEW.profile_version AND r.source_hash=NEW.source_hash AND r.snapshot=NEW.snapshot AND r.state=NEW.state AND r.reason IS NEW.reason AND r.changed_by=NEW.changed_by)
 BEGIN SELECT RAISE(ABORT,'activity_tariff_annex_immutable'); END;
CREATE TRIGGER activity_tariff_annex_history_update BEFORE UPDATE ON activity_tariff_annex_versions BEGIN SELECT RAISE(ABORT,'activity_tariff_annex_immutable'); END;
CREATE TRIGGER activity_tariff_annex_history_delete BEFORE DELETE ON activity_tariff_annex_versions BEGIN SELECT RAISE(ABORT,'activity_tariff_annex_immutable'); END;
