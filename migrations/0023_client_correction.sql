-- Only new explicitly communicated correction messages are client-visible.
-- Do not backfill legacy internal document notes.
ALTER TABLE documents ADD COLUMN client_correction TEXT;
