CREATE TABLE declaration_comparisons (
 id TEXT PRIMARY KEY NOT NULL,
 record_id TEXT NOT NULL REFERENCES declaration_work(id),
 revision TEXT NOT NULL REFERENCES declaration_history(id),
 actor TEXT NOT NULL REFERENCES users(id),
 entries TEXT NOT NULL CHECK(json_valid(entries) AND length(entries)<=3000),
 source_ref TEXT NOT NULL CHECK(length(source_ref) BETWEEN 1 AND 120),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX declaration_comparison_record ON declaration_comparisons(record_id);
CREATE TRIGGER declaration_comparison_update BEFORE UPDATE ON declaration_comparisons
BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
CREATE TRIGGER declaration_comparison_delete BEFORE DELETE ON declaration_comparisons
BEGIN SELECT RAISE(ABORT,'declaration_immutable'); END;
