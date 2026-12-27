-- Additive migration: do not rebuild bank_statements or disturb its existing
-- foreign keys and allocation triggers. Legacy format retains its CSV/text
-- storage discriminator; source_format is the authoritative MT940 tag.
ALTER TABLE bank_statements ADD COLUMN source_format TEXT CHECK(source_format IS NULL OR (source_format='mt940' AND format='csv'));
ALTER TABLE bank_statements ADD COLUMN mt940_statement_key TEXT;
ALTER TABLE bank_statements ADD COLUMN mt940_fingerprint TEXT;
CREATE UNIQUE INDEX bank_mt940_statement_identity ON bank_statements(client_id,account,mt940_statement_key) WHERE source_format='mt940';
CREATE UNIQUE INDEX bank_mt940_fingerprint ON bank_statements(client_id,account,mt940_fingerprint) WHERE source_format='mt940';
CREATE TRIGGER bank_mt940_identity_guard BEFORE INSERT ON bank_statements WHEN NEW.source_format='mt940' AND (NEW.mt940_statement_key IS NULL OR NEW.mt940_fingerprint IS NULL OR length(NEW.mt940_fingerprint)<>64) BEGIN SELECT RAISE(ABORT,'mt940_identity_required'); END;
