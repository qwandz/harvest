-- Separate identifiers for management UI; never expose bearer session/invite hashes.
ALTER TABLE sessions ADD COLUMN public_id TEXT;
ALTER TABLE sessions ADD COLUMN created_at INTEGER;
UPDATE sessions SET public_id=lower(hex(randomblob(16))) WHERE public_id IS NULL;
CREATE UNIQUE INDEX sessions_public_id ON sessions(public_id);
CREATE INDEX sessions_user_expiry ON sessions(user_id,expires);
CREATE TRIGGER sessions_public_meta AFTER INSERT ON sessions WHEN NEW.public_id IS NULL
BEGIN
 UPDATE sessions SET public_id=lower(hex(randomblob(16))), created_at=unixepoch() WHERE hash=NEW.hash;
END;
ALTER TABLE invitations ADD COLUMN public_id TEXT;
UPDATE invitations SET public_id=lower(hex(randomblob(16))) WHERE public_id IS NULL;
CREATE UNIQUE INDEX invitations_public_id ON invitations(public_id);
CREATE INDEX invitations_client_active ON invitations(workspace_id,client_id,consumed,expires);
CREATE TRIGGER invitations_public_meta AFTER INSERT ON invitations WHEN NEW.public_id IS NULL
BEGIN
 UPDATE invitations SET public_id=lower(hex(randomblob(16))) WHERE hash=NEW.hash;
END;
