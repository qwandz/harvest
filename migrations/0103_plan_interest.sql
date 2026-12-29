-- A prospective package is only a preference. No subscription, charge,
-- activation, permission, quota or existing private access is changed.
ALTER TABLE workspaces ADD COLUMN requested_plan TEXT CHECK (requested_plan IS NULL OR requested_plan IN ('free','start','cabinet','pro'));
UPDATE workspaces SET requested_plan='free' WHERE access_mode='pilot' AND requested_plan IS NULL;
