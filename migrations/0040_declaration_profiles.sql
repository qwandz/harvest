CREATE TABLE declaration_profiles (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 form_code TEXT NOT NULL CHECK(length(form_code) BETWEEN 1 AND 20), title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 140), variant TEXT NOT NULL CHECK(length(variant) BETWEEN 1 AND 40),
 applicability TEXT NOT NULL CHECK(applicability IN ('required','not_required','undetermined')), cadence TEXT NOT NULL CHECK(cadence IN ('monthly','quarterly','semiannual','annual','ad_hoc')),
 source_url TEXT NOT NULL CHECK(length(source_url) BETWEEN 1 AND 2048), note TEXT NOT NULL CHECK(length(note) BETWEEN 1 AND 240),
 revision TEXT NOT NULL, created_by TEXT NOT NULL REFERENCES users(id), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT,
 UNIQUE(workspace_id,client_id,form_code,variant)
);
CREATE INDEX declaration_profile_scope ON declaration_profiles(workspace_id,client_id,archived_at,form_code);
CREATE TABLE declaration_profile_history (
 revision TEXT PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES declaration_profiles(id), applicability TEXT NOT NULL, cadence TEXT NOT NULL, source_url TEXT NOT NULL, note TEXT NOT NULL, archived_at TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE declaration_profile_generated (
 record_id TEXT PRIMARY KEY REFERENCES declaration_work(id), profile_id TEXT NOT NULL REFERENCES declaration_profiles(id), profile_revision TEXT NOT NULL REFERENCES declaration_profile_history(revision)
);
CREATE TRIGGER declaration_profile_guard_insert BEFORE INSERT ON declaration_profiles
 WHEN NEW.archived_at IS NOT NULL OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (SELECT count(*) FROM declaration_profiles WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=30
 OR (SELECT count(*) FROM declaration_profiles WHERE workspace_id=NEW.workspace_id)>=600
BEGIN SELECT RAISE(ABORT,'declaration_profile_guard'); END;
CREATE TRIGGER declaration_profile_guard_update BEFORE UPDATE ON declaration_profiles
 WHEN OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id OR NEW.form_code<>OLD.form_code OR NEW.title<>OLD.title OR NEW.variant<>OLD.variant OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision
 OR (SELECT count(*) FROM declaration_profile_history WHERE profile_id=OLD.id)>=30
BEGIN SELECT RAISE(ABORT,'declaration_profile_guard'); END;
CREATE TRIGGER declaration_profile_history_insert AFTER INSERT ON declaration_profiles BEGIN
 INSERT INTO declaration_profile_history(revision,profile_id,applicability,cadence,source_url,note,archived_at) VALUES(NEW.revision,NEW.id,NEW.applicability,NEW.cadence,NEW.source_url,NEW.note,NEW.archived_at);
END;
CREATE TRIGGER declaration_profile_history_update AFTER UPDATE ON declaration_profiles BEGIN
 INSERT INTO declaration_profile_history(revision,profile_id,applicability,cadence,source_url,note,archived_at) VALUES(NEW.revision,NEW.id,NEW.applicability,NEW.cadence,NEW.source_url,NEW.note,NEW.archived_at);
END;
CREATE TRIGGER declaration_profile_no_delete BEFORE DELETE ON declaration_profiles BEGIN SELECT RAISE(ABORT,'declaration_profile_immutable'); END;
CREATE TRIGGER declaration_profile_history_no_update BEFORE UPDATE ON declaration_profile_history BEGIN SELECT RAISE(ABORT,'declaration_profile_immutable'); END;
CREATE TRIGGER declaration_profile_history_no_delete BEFORE DELETE ON declaration_profile_history BEGIN SELECT RAISE(ABORT,'declaration_profile_immutable'); END;
CREATE TRIGGER declaration_profile_generated_guard BEFORE INSERT ON declaration_profile_generated
 WHEN NOT EXISTS(SELECT 1 FROM declaration_profiles p JOIN declaration_work r ON r.workspace_id=p.workspace_id AND r.client_id=p.client_id AND r.form_code=p.form_code AND r.variant=p.variant JOIN declaration_profile_history h ON h.profile_id=p.id AND h.revision=NEW.profile_revision WHERE p.id=NEW.profile_id AND r.id=NEW.record_id AND h.applicability='required' AND h.archived_at IS NULL)
BEGIN SELECT RAISE(ABORT,'declaration_profile_guard'); END;
CREATE TRIGGER declaration_profile_generated_no_update BEFORE UPDATE ON declaration_profile_generated BEGIN SELECT RAISE(ABORT,'declaration_profile_immutable'); END;
CREATE TRIGGER declaration_profile_generated_no_delete BEFORE DELETE ON declaration_profile_generated BEGIN SELECT RAISE(ABORT,'declaration_profile_immutable'); END;
