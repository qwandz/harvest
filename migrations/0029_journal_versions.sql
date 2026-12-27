CREATE TABLE journal_draft_versions (
 draft_id TEXT NOT NULL REFERENCES journal_drafts(id),
 version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 21),
 revision TEXT NOT NULL,
 event TEXT NOT NULL CHECK(event IN ('baseline','created','edited','archived')),
 entry_date TEXT NOT NULL, description TEXT NOT NULL,
 lines TEXT NOT NULL CHECK(json_valid(lines) AND json_type(lines)='array' AND json_array_length(lines) BETWEEN 2 AND 20),
 saved_at TEXT NOT NULL, archived_at TEXT,
 PRIMARY KEY(draft_id,version_no), UNIQUE(draft_id,revision)
);
-- Preserve only the existing saved state. No prior edits are reconstructed.
INSERT INTO journal_draft_versions(draft_id,version_no,revision,event,entry_date,description,lines,saved_at,archived_at)
 SELECT id,1,revision,'baseline',entry_date,description,lines,updated_at,archived_at FROM journal_drafts;
-- Prevent direct replacement or new insertion that does not exactly correspond
-- to the current parent revision and the next bounded version.
CREATE TRIGGER journal_version_insert_guard BEFORE INSERT ON journal_draft_versions
WHEN EXISTS(SELECT 1 FROM journal_draft_versions WHERE draft_id=NEW.draft_id AND (version_no=NEW.version_no OR revision=NEW.revision))
 OR NEW.version_no<>coalesce((SELECT max(version_no)+1 FROM journal_draft_versions WHERE draft_id=NEW.draft_id),1)
 OR NEW.event='baseline'
 OR (NEW.event='created' AND NEW.version_no<>1)
 OR (NEW.event<>'created' AND NEW.version_no=1)
 OR (NEW.event='edited' AND NEW.version_no>20)
 OR NOT EXISTS(SELECT 1 FROM journal_drafts d WHERE d.id=NEW.draft_id AND d.revision=NEW.revision AND d.entry_date=NEW.entry_date AND d.description=NEW.description AND d.lines=NEW.lines AND d.updated_at=NEW.saved_at AND d.archived_at IS NEW.archived_at AND (NEW.event='archived')=(d.archived_at IS NOT NULL))
BEGIN SELECT RAISE(ABORT,'journal_version_insert_guard'); END;
CREATE TRIGGER journal_version_no_update BEFORE UPDATE ON journal_draft_versions
BEGIN SELECT RAISE(ABORT,'journal_version_immutable'); END;
CREATE TRIGGER journal_version_no_delete BEFORE DELETE ON journal_draft_versions
BEGIN SELECT RAISE(ABORT,'journal_version_immutable'); END;
CREATE TRIGGER journal_draft_no_delete BEFORE DELETE ON journal_drafts
BEGIN SELECT RAISE(ABORT,'journal_version_immutable'); END;
CREATE TRIGGER journal_draft_no_replace BEFORE INSERT ON journal_drafts WHEN EXISTS(SELECT 1 FROM journal_drafts WHERE id=NEW.id) OR NEW.archived_at IS NOT NULL
BEGIN SELECT RAISE(ABORT,'journal_version_immutable'); END;
CREATE TRIGGER journal_version_edit_cap BEFORE UPDATE ON journal_drafts WHEN NEW.archived_at IS NULL AND (SELECT count(*) FROM journal_draft_versions WHERE draft_id=OLD.id)>=20
BEGIN SELECT RAISE(ABORT,'journal_version_limit'); END;
CREATE TRIGGER journal_version_created AFTER INSERT ON journal_drafts BEGIN
 INSERT INTO journal_draft_versions(draft_id,version_no,revision,event,entry_date,description,lines,saved_at,archived_at)
 VALUES(NEW.id,1,NEW.revision,'created',NEW.entry_date,NEW.description,NEW.lines,NEW.updated_at,NEW.archived_at);
END;
CREATE TRIGGER journal_version_updated AFTER UPDATE ON journal_drafts BEGIN
 INSERT INTO journal_draft_versions(draft_id,version_no,revision,event,entry_date,description,lines,saved_at,archived_at)
 VALUES(NEW.id,(SELECT coalesce(max(version_no),0)+1 FROM journal_draft_versions WHERE draft_id=NEW.id),NEW.revision,CASE WHEN NEW.archived_at IS NOT NULL THEN 'archived' ELSE 'edited' END,NEW.entry_date,NEW.description,NEW.lines,NEW.updated_at,NEW.archived_at);
END;
