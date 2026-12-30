-- A previous identifier cannot provide evidence about a replacement taxpayer.
CREATE TRIGGER client_invalidate_integration_checks AFTER UPDATE OF cui ON clients
WHEN OLD.cui IS NOT NEW.cui
BEGIN
 DELETE FROM integration_checks WHERE workspace_id=OLD.workspace_id AND client_id=OLD.id;
 DELETE FROM anaf_sync_reports WHERE workspace_id=OLD.workspace_id AND client_id=OLD.id;
END;
