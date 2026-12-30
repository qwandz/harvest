CREATE TABLE declaration_dates(
 revision TEXT PRIMARY KEY,record_id TEXT NOT NULL REFERENCES declaration_work(id),
 details TEXT NOT NULL CHECK(json_valid(details) AND length(details)<=1500),
 actor TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX declaration_dates_lookup ON declaration_dates(record_id);
CREATE TRIGGER declaration_date_guard BEFORE INSERT ON declaration_dates
WHEN NOT EXISTS(SELECT 1 FROM declaration_work r JOIN users u ON u.workspace_id=r.workspace_id
 WHERE r.id=NEW.record_id AND r.revision=NEW.revision AND r.due_date=json_extract(NEW.details,'$.filing') AND u.role='accountant' AND u.id=NEW.actor)
BEGIN SELECT RAISE(ABORT,'declaration_guard'); END;
CREATE TRIGGER declaration_date_history_update BEFORE UPDATE ON declaration_dates
BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
CREATE TRIGGER declaration_date_history_delete BEFORE DELETE ON declaration_dates
BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
