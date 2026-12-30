-- Source of a private journal draft is immutable. Existing document bank_revision
-- rotates atomically when data or approval eligibility changes (0019).
ALTER TABLE journal_drafts ADD COLUMN source_document_id TEXT REFERENCES documents(id) ON DELETE RESTRICT;
ALTER TABLE journal_drafts ADD COLUMN source_document_revision TEXT;
ALTER TABLE journal_drafts ADD COLUMN source_document_hash TEXT;
ALTER TABLE journal_drafts ADD COLUMN source_document_minor INTEGER;
CREATE UNIQUE INDEX journal_active_document_source ON journal_drafts(source_document_id)
 WHERE source_document_id IS NOT NULL AND archived_at IS NULL;

-- Only the exact legacy UI-generated 'Document ... · UUID' pattern qualifies.
-- Never invent a source revision for those older drafts.
CREATE VIEW journal_drafts_source_view AS
 WITH drafts AS (SELECT j.*,CASE WHEN j.source_document_id IS NULL AND substr(j.description,1,9)='Document '
 AND substr(j.description,-39,3)=' · ' AND length(substr(j.description,-36))=36
 AND substr(j.description,-28,1)='-' AND substr(j.description,-23,1)='-'
 AND substr(j.description,-18,1)='-' AND substr(j.description,-13,1)='-'
 AND length(replace(substr(j.description,-36),'-',''))=32 AND substr(j.description,-36) NOT GLOB '*[^a-f0-9-]*'
 THEN substr(j.description,-36) END AS legacy_source_document_id FROM journal_drafts j)
 SELECT j.*,CASE WHEN j.source_document_id IS NOT NULL THEN CASE WHEN EXISTS(
 SELECT 1 FROM documents d WHERE d.id=j.source_document_id AND d.workspace_id=j.workspace_id
 AND d.client_id=j.client_id AND d.kind IN ('invoice','receipt','z') AND d.status='approved'
 AND d.bank_revision=j.source_document_revision
 ) THEN 'current' ELSE 'stale' END
 WHEN j.legacy_source_document_id IS NOT NULL THEN 'legacy_unverified' ELSE 'manual' END AS source_state
 FROM drafts j;

CREATE TRIGGER journal_source_insert_guard BEFORE INSERT ON journal_drafts
BEGIN
 SELECT CASE WHEN NEW.source_document_id IS NULL AND (NEW.source_document_revision IS NOT NULL OR NEW.source_document_hash IS NOT NULL OR NEW.source_document_minor IS NOT NULL)
 OR NEW.source_document_id IS NOT NULL AND (
  NEW.source_document_revision IS NULL OR length(NEW.source_document_revision) NOT IN (0,32) OR NEW.source_document_revision GLOB '*[^a-f0-9]*'
  OR NEW.source_document_hash IS NULL OR length(NEW.source_document_hash)<>64 OR NEW.source_document_hash GLOB '*[^a-f0-9]*'
  OR typeof(NEW.source_document_minor)<>'integer' OR NEW.source_document_minor NOT BETWEEN 1 AND 9999999999
  OR NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=NEW.source_document_id AND d.workspace_id=NEW.workspace_id
   AND d.client_id=NEW.client_id AND d.kind IN ('invoice','receipt','z') AND d.status='approved'
   AND d.bank_revision=NEW.source_document_revision AND CASE WHEN json_valid(d.data) THEN
    json_extract(d.data,'$.currency')='RON' AND json_extract(d.data,'$.date')=NEW.entry_date AND json_type(d.data,'$.total') IN ('integer','real')
    AND abs(CAST(json_extract(d.data,'$.total') AS REAL)*100-NEW.source_document_minor)<0.000001 ELSE 0 END)
  OR (SELECT coalesce(sum(CASE WHEN json_extract(value,'$.side')='debit' THEN json_extract(value,'$.amount') ELSE 0 END),0) FROM json_each(NEW.lines))<>NEW.source_document_minor
  OR EXISTS(SELECT 1 FROM journal_drafts_source_view j WHERE j.workspace_id=NEW.workspace_id
    AND j.client_id=NEW.client_id AND j.archived_at IS NULL AND j.legacy_source_document_id=NEW.source_document_id)
 ) THEN RAISE(ABORT,'journal_source_stale') END;
 SELECT CASE WHEN NEW.source_document_id IS NULL AND substr(NEW.description,1,9)='Document ' AND substr(NEW.description,-39,3)=' · '
 AND length(substr(NEW.description,-36))=36 AND substr(NEW.description,-28,1)='-' AND substr(NEW.description,-23,1)='-'
 AND substr(NEW.description,-18,1)='-' AND substr(NEW.description,-13,1)='-' AND length(replace(substr(NEW.description,-36),'-',''))=32
 AND substr(NEW.description,-36) NOT GLOB '*[^a-f0-9-]*' THEN RAISE(ABORT,'journal_source_required') END;
END;

CREATE TRIGGER journal_source_immutable BEFORE UPDATE ON journal_drafts
WHEN NEW.source_document_id IS NOT OLD.source_document_id OR NEW.source_document_revision IS NOT OLD.source_document_revision
 OR NEW.source_document_hash IS NOT OLD.source_document_hash OR NEW.source_document_minor IS NOT OLD.source_document_minor
BEGIN SELECT RAISE(ABORT,'journal_source_immutable'); END;

CREATE TRIGGER journal_source_update_guard BEFORE UPDATE ON journal_drafts WHEN NEW.archived_at IS NULL
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM journal_drafts_source_view j WHERE j.id=OLD.id AND j.source_state IN ('stale','legacy_unverified'))
 OR NEW.source_document_id IS NOT NULL AND (
  NEW.entry_date<>OLD.entry_date
  OR (SELECT coalesce(sum(CASE WHEN json_extract(value,'$.side')='debit' THEN json_extract(value,'$.amount') ELSE 0 END),0) FROM json_each(NEW.lines))<>NEW.source_document_minor
 )
 OR NEW.source_document_id IS NULL AND substr(NEW.description,1,9)='Document ' AND substr(NEW.description,-39,3)=' · '
 AND length(substr(NEW.description,-36))=36 AND substr(NEW.description,-28,1)='-' AND substr(NEW.description,-23,1)='-'
 AND substr(NEW.description,-18,1)='-' AND substr(NEW.description,-13,1)='-' AND length(replace(substr(NEW.description,-36),'-',''))=32
 AND substr(NEW.description,-36) NOT GLOB '*[^a-f0-9-]*'
 THEN RAISE(ABORT,'journal_source_stale') END;
END;

-- Private draft preparation and accounting export are separate choices.
CREATE TRIGGER journal_source_export_guard BEFORE UPDATE OF status ON documents
WHEN OLD.status<>'exported' AND NEW.status='exported' AND EXISTS(
 SELECT 1 FROM journal_drafts_source_view j WHERE j.workspace_id=OLD.workspace_id AND j.client_id=OLD.client_id AND j.archived_at IS NULL
 AND (j.source_document_id=OLD.id OR j.legacy_source_document_id=OLD.id)
)
BEGIN SELECT RAISE(ABORT,'journal_source_export_conflict'); END;

-- Layer a clear staged-archive error on the restricted source foreign key
-- introduced above. The FK protects all deletes, including archived history.
CREATE TRIGGER documents_lifecycle_journal_source_guard BEFORE DELETE ON documents
WHEN EXISTS(SELECT 1 FROM archived_documents a WHERE a.id=OLD.id)
 AND EXISTS(SELECT 1 FROM "journal_drafts" j WHERE j.workspace_id=OLD.workspace_id AND j.client_id=OLD.client_id AND j."source_document_id"=OLD.id)
BEGIN SELECT RAISE(ABORT,'document_lifecycle_linked_or_protected'); END;

-- Restore remains reversible only while the archival document's original
-- period is open. A later submission/seal/prepared annual dossier blocks the
-- reinsert atomically, even when it races after the UI/API preflight.
-- Normal new-document inserts do not match an existing archived record.
CREATE TRIGGER documents_lifecycle_restore_period_guard BEFORE INSERT ON documents
WHEN EXISTS(SELECT 1 FROM archived_documents a WHERE a.id=NEW.id AND a.workspace_id=NEW.workspace_id AND a.client_id=NEW.client_id)
BEGIN
 SELECT CASE WHEN EXISTS(SELECT 1 FROM monthly_packets p WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.status='submitted' AND (p.period=NEW.intake_period OR p.period=substr(CASE WHEN json_valid(NEW.data) THEN json_extract(NEW.data,'$.date') END,1,7) OR (NEW.intake_period IS NULL AND (NOT json_valid(NEW.data) OR length(COALESCE(CASE WHEN json_valid(NEW.data) THEN json_extract(NEW.data,'$.date') END,''))<>10)))) THEN RAISE(ABORT,'document_lifecycle_restore_period_closed') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM work_month_seals p WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.state='sealed' AND (p.period=NEW.intake_period OR p.period=substr(CASE WHEN json_valid(NEW.data) THEN json_extract(NEW.data,'$.date') END,1,7) OR (NEW.intake_period IS NULL AND (NOT json_valid(NEW.data) OR length(COALESCE(CASE WHEN json_valid(NEW.data) THEN json_extract(NEW.data,'$.date') END,''))<>10)))) THEN RAISE(ABORT,'document_lifecycle_restore_period_closed') END;
 SELECT CASE WHEN EXISTS(SELECT 1 FROM work_annual_dossiers p WHERE p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.state='prepared' AND (p.year=substr(NEW.intake_period,1,4) OR p.year=substr(CASE WHEN json_valid(NEW.data) THEN json_extract(NEW.data,'$.date') END,1,4) OR NEW.intake_period IS NULL)) THEN RAISE(ABORT,'document_lifecycle_restore_period_closed') END;
END;
