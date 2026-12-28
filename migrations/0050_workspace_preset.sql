-- Presentation preference only, independent of workspace access_mode and roles.
-- Existing and new workspaces default to the unchanged accountant interface.
ALTER TABLE workspaces ADD COLUMN presentation_preset TEXT NOT NULL DEFAULT 'accountant' CHECK(presentation_preset IN ('accountant','law','business'));
ALTER TABLE workspaces ADD COLUMN presentation_revision TEXT NOT NULL DEFAULT '' CHECK(presentation_revision='' OR (length(presentation_revision)=36 AND presentation_revision NOT GLOB '*[^0-9a-f-]*' AND substr(presentation_revision,9,1)='-' AND substr(presentation_revision,14,1)='-' AND substr(presentation_revision,19,1)='-' AND substr(presentation_revision,24,1)='-'));
