-- Optional per-user TOTP, pending setup scoped to a current authenticated session.
ALTER TABLE users ADD COLUMN mfa_revision TEXT NOT NULL DEFAULT '';
ALTER TABLE users ADD COLUMN mfa_encrypted TEXT;
ALTER TABLE users ADD COLUMN mfa_last_step INTEGER NOT NULL DEFAULT -1;
CREATE TABLE mfa_pending(
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 id TEXT NOT NULL UNIQUE,
 session_hash TEXT NOT NULL,
 revision TEXT NOT NULL,
 encrypted TEXT NOT NULL,
 expires INTEGER NOT NULL
);
CREATE TABLE mfa_recovery(
 user_id TEXT NOT NULL REFERENCES users(id),
 revision TEXT NOT NULL,
 hash TEXT NOT NULL,
 PRIMARY KEY(user_id,revision,hash)
);
