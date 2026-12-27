-- Preserve existing accounts, password hashes and sessions.
ALTER TABLE users ADD COLUMN username TEXT COLLATE NOCASE;
CREATE UNIQUE INDEX users_username_unique ON users(username);
-- The original cabinet has one accountant. Derive their existing login alias
-- from the email local part, only when the alias is a valid username.
UPDATE users
SET username = lower(substr(email, 1, instr(email, '@') - 1))
WHERE workspace_id = 'harvest-owner' AND role = 'accountant'
  AND (SELECT count(*) FROM users WHERE workspace_id = 'harvest-owner' AND role = 'accountant') = 1
  AND length(substr(email, 1, instr(email, '@') - 1)) BETWEEN 3 AND 40
  AND lower(substr(email, 1, instr(email, '@') - 1)) NOT GLOB '*[^a-z0-9_.-]*';
