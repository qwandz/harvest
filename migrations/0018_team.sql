-- Team users are stored with the least privileged legacy role (client, no
-- client binding). The immutable marker resolves the effective collaborator
-- role. Absence of marker + null client binding is an invalid identity.
CREATE TABLE team_members(
 user_id TEXT PRIMARY KEY REFERENCES users(id),
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
 revision TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(user_id,workspace_id)
);
CREATE INDEX team_members_workspace ON team_members(workspace_id,active);
CREATE TRIGGER team_members_validate BEFORE INSERT ON team_members WHEN NOT EXISTS(
 SELECT 1 FROM users WHERE id=NEW.user_id AND workspace_id=NEW.workspace_id AND role='client' AND client_id IS NULL
) BEGIN SELECT RAISE(ABORT,'Invalid team identity'); END;
CREATE TRIGGER team_members_immutable BEFORE DELETE ON team_members BEGIN SELECT RAISE(ABORT,'Team marker is immutable'); END;
CREATE TRIGGER team_members_identity BEFORE UPDATE OF user_id,workspace_id ON team_members BEGIN SELECT RAISE(ABORT,'Team marker is immutable'); END;
CREATE TABLE team_grants(
 user_id TEXT NOT NULL,
 workspace_id TEXT NOT NULL,
 client_id TEXT NOT NULL REFERENCES clients(id),
 PRIMARY KEY(user_id,client_id),
 FOREIGN KEY(user_id,workspace_id) REFERENCES team_members(user_id,workspace_id)
);
CREATE TRIGGER team_grants_validate BEFORE INSERT ON team_grants WHEN NOT EXISTS(
 SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id
) BEGIN SELECT RAISE(ABORT,'Invalid team scope'); END;
CREATE TABLE team_invites(
 id TEXT PRIMARY KEY,
 hash TEXT UNIQUE NOT NULL,
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 email TEXT NOT NULL,
 expires INTEGER NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','revoked','redeemed')) DEFAULT 'pending',
 claimed_user_id TEXT,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX team_invites_workspace ON team_invites(workspace_id,state,expires);
CREATE TABLE team_invite_grants(
 invitation_id TEXT NOT NULL REFERENCES team_invites(id),
 client_id TEXT NOT NULL REFERENCES clients(id),
 PRIMARY KEY(invitation_id,client_id)
);
CREATE TRIGGER team_invite_grants_validate BEFORE INSERT ON team_invite_grants WHEN NOT EXISTS(
 SELECT 1 FROM team_invites i JOIN clients c ON c.workspace_id=i.workspace_id WHERE i.id=NEW.invitation_id AND c.id=NEW.client_id
) BEGIN SELECT RAISE(ABORT,'Invalid invite scope'); END;
