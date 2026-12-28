-- Cabinet-only projects and manually dated milestones, independent of
-- monthly workflow_tasks, legal cases, filings and client portal notices.
CREATE TABLE practice_projects_work(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 reference TEXT NOT NULL CHECK(length(reference) BETWEEN 1 AND 100),reference_key TEXT NOT NULL CHECK(length(reference_key) BETWEEN 1 AND 200),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),state TEXT NOT NULL CHECK(state IN ('planned','active','completed','cancelled')),
 start_date TEXT NOT NULL CHECK(start_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(start_date,'+0 days') IS start_date),
 end_date TEXT CHECK(end_date IS NULL OR (end_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(end_date,'+0 days') IS end_date AND end_date>=start_date)),
 document_id TEXT REFERENCES documents(id),revision TEXT NOT NULL UNIQUE,archived_at TEXT,
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(workspace_id,client_id,reference_key)
);
CREATE INDEX practice_projects_work_scope ON practice_projects_work(workspace_id,client_id,archived_at,created_at,id);
CREATE TABLE practice_project_templates(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),title_key TEXT NOT NULL CHECK(length(title_key) BETWEEN 1 AND 240),
 steps TEXT NOT NULL CHECK(json_valid(steps) AND json_type(steps)='array' AND json_array_length(steps) BETWEEN 1 AND 20),
 revision TEXT NOT NULL UNIQUE,archived_at TEXT,created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(workspace_id,title_key)
);
CREATE INDEX practice_project_templates_scope ON practice_project_templates(workspace_id,archived_at,title_key);
CREATE TABLE practice_project_instances(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 project_id TEXT NOT NULL REFERENCES practice_projects_work(id),template_id TEXT NOT NULL REFERENCES practice_project_templates(id),
 project_revision TEXT NOT NULL,template_revision TEXT NOT NULL,template_title TEXT NOT NULL,
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='array' AND json_array_length(snapshot) BETWEEN 1 AND 20),
 created_by TEXT NOT NULL REFERENCES users(id),created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(project_id,template_id)
);
CREATE INDEX practice_project_instances_scope ON practice_project_instances(project_id,workspace_id,client_id);
CREATE TABLE practice_project_steps(
 id TEXT PRIMARY KEY NOT NULL,workspace_id TEXT NOT NULL REFERENCES workspaces(id),client_id TEXT NOT NULL REFERENCES clients(id),
 project_id TEXT NOT NULL REFERENCES practice_projects_work(id),instance_id TEXT NOT NULL REFERENCES practice_project_instances(id),
 position INTEGER NOT NULL CHECK(position BETWEEN 1 AND 20),title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 160),
 criteria TEXT NOT NULL CHECK(length(criteria) BETWEEN 1 AND 240),due_date TEXT NOT NULL CHECK(due_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(due_date,'+0 days') IS due_date),
 state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','done','cancelled')),revision TEXT NOT NULL UNIQUE,
 created_by TEXT NOT NULL REFERENCES users(id),changed_by TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,UNIQUE(instance_id,position)
);
CREATE INDEX practice_project_steps_scope ON practice_project_steps(project_id,instance_id,position);
CREATE TABLE practice_project_versions(
 entity_kind TEXT NOT NULL CHECK(entity_kind IN ('project','template','step')),entity_id TEXT NOT NULL,
 version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50),revision TEXT NOT NULL UNIQUE,
 reason TEXT NOT NULL CHECK(length(reason)<=180),snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(entity_kind,entity_id,version_no)
);
CREATE TRIGGER practice_project_insert BEFORE INSERT ON practice_projects_work WHEN
 NEW.archived_at IS NOT NULL OR NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM clients WHERE id=NEW.client_id AND workspace_id=NEW.workspace_id)
 OR (NEW.document_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM documents WHERE id=NEW.document_id AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND status<>'rejected'))
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM practice_projects_work WHERE workspace_id=NEW.workspace_id)>=1000
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;
CREATE TRIGGER practice_project_update BEFORE UPDATE ON practice_projects_work WHEN
 OLD.archived_at IS NOT NULL OR NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id
 OR NEW.reference IS NOT OLD.reference OR NEW.reference_key IS NOT OLD.reference_key OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
 OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.archived_at IS NOT NULL AND (NEW.title IS NOT OLD.title OR NEW.state IS NOT OLD.state OR NEW.start_date IS NOT OLD.start_date OR NEW.end_date IS NOT OLD.end_date OR NEW.document_id IS NOT OLD.document_id))
 OR (NEW.archived_at IS NULL AND NEW.document_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM documents WHERE id=NEW.document_id AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND status<>'rejected'))
 OR EXISTS(SELECT 1 FROM practice_project_steps WHERE project_id=NEW.id AND (due_date<NEW.start_date OR (NEW.end_date IS NOT NULL AND due_date>NEW.end_date)))
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM practice_project_versions WHERE entity_kind='project' AND entity_id=OLD.id)>=CASE WHEN NEW.archived_at IS NULL THEN 49 ELSE 50 END
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;
CREATE TRIGGER practice_template_insert BEFORE INSERT ON practice_project_templates WHEN
 NEW.archived_at IS NOT NULL OR NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM practice_project_templates WHERE workspace_id=NEW.workspace_id)>=100
 OR EXISTS(SELECT 1 FROM json_each(NEW.steps) x WHERE json_type(x.value,'$.title') IS NOT 'text' OR length(trim(json_extract(x.value,'$.title'))) NOT BETWEEN 1 AND 160 OR json_type(x.value,'$.criteria') IS NOT 'text' OR length(trim(json_extract(x.value,'$.criteria'))) NOT BETWEEN 1 AND 240)
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;
CREATE TRIGGER practice_template_update BEFORE UPDATE ON practice_project_templates WHEN
 OLD.archived_at IS NOT NULL OR NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
 OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.archived_at IS NOT NULL AND (NEW.title IS NOT OLD.title OR NEW.title_key IS NOT OLD.title_key OR NEW.steps IS NOT OLD.steps))
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM practice_project_versions WHERE entity_kind='template' AND entity_id=OLD.id)>=CASE WHEN NEW.archived_at IS NULL THEN 49 ELSE 50 END
 OR EXISTS(SELECT 1 FROM json_each(NEW.steps) x WHERE json_type(x.value,'$.title') IS NOT 'text' OR length(trim(json_extract(x.value,'$.title'))) NOT BETWEEN 1 AND 160 OR json_type(x.value,'$.criteria') IS NOT 'text' OR length(trim(json_extract(x.value,'$.criteria'))) NOT BETWEEN 1 AND 240)
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;
CREATE TRIGGER practice_instance_insert BEFORE INSERT ON practice_project_instances WHEN
 NOT EXISTS(SELECT 1 FROM practice_projects_work p WHERE p.id=NEW.project_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id AND p.revision=NEW.project_revision AND p.state='active' AND p.archived_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM practice_project_templates t WHERE t.id=NEW.template_id AND t.workspace_id=NEW.workspace_id AND t.revision=NEW.template_revision AND t.title=NEW.template_title AND t.archived_at IS NULL AND json_array_length(t.steps)=json_array_length(NEW.snapshot))
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.created_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.created_by))
 OR (SELECT count(*) FROM practice_project_instances WHERE project_id=NEW.project_id)>=10
 OR EXISTS(SELECT 1 FROM json_each(NEW.snapshot) x JOIN practice_project_templates t ON t.id=NEW.template_id JOIN practice_projects_work p ON p.id=NEW.project_id
 WHERE json_extract(x.value,'$.title') IS NOT json_extract(t.steps,'$['||x.key||'].title') OR json_extract(x.value,'$.criteria') IS NOT json_extract(t.steps,'$['||x.key||'].criteria') OR json_extract(x.value,'$.position') IS NOT x.key+1
 OR json_extract(x.value,'$.due_date')<p.start_date OR (p.end_date IS NOT NULL AND json_extract(x.value,'$.due_date')>p.end_date))
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;
CREATE TRIGGER practice_instance_steps AFTER INSERT ON practice_project_instances BEGIN
 INSERT INTO practice_project_steps(id,workspace_id,client_id,project_id,instance_id,position,title,criteria,due_date,revision,created_by,changed_by)
 SELECT json_extract(x.value,'$.id'),NEW.workspace_id,NEW.client_id,NEW.project_id,NEW.id,json_extract(x.value,'$.position'),json_extract(x.value,'$.title'),json_extract(x.value,'$.criteria'),json_extract(x.value,'$.due_date'),json_extract(x.value,'$.revision'),NEW.created_by,NEW.created_by FROM json_each(NEW.snapshot) x;
END;
CREATE TRIGGER practice_step_insert BEFORE INSERT ON practice_project_steps WHEN
 NEW.state<>'pending' OR NEW.reason<>'' OR NEW.created_by<>NEW.changed_by
 OR NOT EXISTS(SELECT 1 FROM practice_project_instances i,json_each(i.snapshot) x WHERE i.id=NEW.instance_id AND i.workspace_id=NEW.workspace_id AND i.client_id=NEW.client_id AND i.project_id=NEW.project_id AND i.created_by=NEW.created_by AND json_extract(x.value,'$.id')=NEW.id AND json_extract(x.value,'$.revision')=NEW.revision AND json_extract(x.value,'$.position')=NEW.position AND json_extract(x.value,'$.title')=NEW.title AND json_extract(x.value,'$.criteria')=NEW.criteria AND json_extract(x.value,'$.due_date')=NEW.due_date)
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;
CREATE TRIGGER practice_step_update BEFORE UPDATE ON practice_project_steps WHEN
 NEW.id IS NOT OLD.id OR NEW.workspace_id IS NOT OLD.workspace_id OR NEW.client_id IS NOT OLD.client_id OR NEW.project_id IS NOT OLD.project_id OR NEW.instance_id IS NOT OLD.instance_id
 OR NEW.position IS NOT OLD.position OR NEW.title IS NOT OLD.title OR NEW.criteria IS NOT OLD.criteria OR NEW.due_date IS NOT OLD.due_date OR NEW.created_by IS NOT OLD.created_by OR NEW.created_at IS NOT OLD.created_at
 OR NEW.state=OLD.state OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR NOT EXISTS(SELECT 1 FROM practice_projects_work WHERE id=NEW.project_id AND workspace_id=NEW.workspace_id AND client_id=NEW.client_id AND state='active' AND archived_at IS NULL)
 OR NOT EXISTS(SELECT 1 FROM users WHERE id=NEW.changed_by AND workspace_id=NEW.workspace_id AND role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=NEW.changed_by))
 OR (SELECT count(*) FROM practice_project_versions WHERE entity_kind='step' AND entity_id=OLD.id)>=50
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;

CREATE TRIGGER practice_project_history_insert AFTER INSERT ON practice_projects_work BEGIN
 INSERT INTO practice_project_versions(entity_kind,entity_id,version_no,revision,reason,snapshot) VALUES('project',NEW.id,(SELECT count(*)+1 FROM practice_project_versions WHERE entity_kind='project' AND entity_id=NEW.id),NEW.revision,NEW.reason,json_object('reference',NEW.reference,'title',NEW.title,'state',NEW.state,'start_date',NEW.start_date,'end_date',NEW.end_date,'document_id',NEW.document_id,'archived_at',NEW.archived_at));
END;

CREATE TRIGGER practice_project_history_update AFTER UPDATE ON practice_projects_work BEGIN
 INSERT INTO practice_project_versions(entity_kind,entity_id,version_no,revision,reason,snapshot) VALUES('project',NEW.id,(SELECT count(*)+1 FROM practice_project_versions WHERE entity_kind='project' AND entity_id=NEW.id),NEW.revision,NEW.reason,json_object('reference',NEW.reference,'title',NEW.title,'state',NEW.state,'start_date',NEW.start_date,'end_date',NEW.end_date,'document_id',NEW.document_id,'archived_at',NEW.archived_at));
END;
CREATE TRIGGER practice_project_no_delete BEFORE DELETE ON practice_projects_work BEGIN SELECT RAISE(ABORT,'practice_project_immutable'); END;

CREATE TRIGGER practice_template_history_insert AFTER INSERT ON practice_project_templates BEGIN
 INSERT INTO practice_project_versions(entity_kind,entity_id,version_no,revision,reason,snapshot) VALUES('template',NEW.id,(SELECT count(*)+1 FROM practice_project_versions WHERE entity_kind='template' AND entity_id=NEW.id),NEW.revision,NEW.reason,json_object('title',NEW.title,'steps',json(NEW.steps),'archived_at',NEW.archived_at));
END;

CREATE TRIGGER practice_template_history_update AFTER UPDATE ON practice_project_templates BEGIN
 INSERT INTO practice_project_versions(entity_kind,entity_id,version_no,revision,reason,snapshot) VALUES('template',NEW.id,(SELECT count(*)+1 FROM practice_project_versions WHERE entity_kind='template' AND entity_id=NEW.id),NEW.revision,NEW.reason,json_object('title',NEW.title,'steps',json(NEW.steps),'archived_at',NEW.archived_at));
END;
CREATE TRIGGER practice_template_no_delete BEFORE DELETE ON practice_project_templates BEGIN SELECT RAISE(ABORT,'practice_project_immutable'); END;

CREATE TRIGGER practice_step_history_insert AFTER INSERT ON practice_project_steps BEGIN
 INSERT INTO practice_project_versions(entity_kind,entity_id,version_no,revision,reason,snapshot) VALUES('step',NEW.id,(SELECT count(*)+1 FROM practice_project_versions WHERE entity_kind='step' AND entity_id=NEW.id),NEW.revision,NEW.reason,json_object('state',NEW.state,'title',NEW.title,'criteria',NEW.criteria,'position',NEW.position,'due_date',NEW.due_date));
END;

CREATE TRIGGER practice_step_history_update AFTER UPDATE ON practice_project_steps BEGIN
 INSERT INTO practice_project_versions(entity_kind,entity_id,version_no,revision,reason,snapshot) VALUES('step',NEW.id,(SELECT count(*)+1 FROM practice_project_versions WHERE entity_kind='step' AND entity_id=NEW.id),NEW.revision,NEW.reason,json_object('state',NEW.state,'title',NEW.title,'criteria',NEW.criteria,'position',NEW.position,'due_date',NEW.due_date));
END;
CREATE TRIGGER practice_step_no_delete BEFORE DELETE ON practice_project_steps BEGIN SELECT RAISE(ABORT,'practice_project_immutable'); END;
CREATE TRIGGER practice_instance_no_update BEFORE UPDATE ON practice_project_instances BEGIN SELECT RAISE(ABORT,'practice_project_immutable'); END;
CREATE TRIGGER practice_instance_no_delete BEFORE DELETE ON practice_project_instances BEGIN SELECT RAISE(ABORT,'practice_project_immutable'); END;
CREATE TRIGGER practice_project_versions_insert BEFORE INSERT ON practice_project_versions WHEN
 NEW.version_no<>(SELECT count(*)+1 FROM practice_project_versions WHERE entity_kind=NEW.entity_kind AND entity_id=NEW.entity_id)
 OR NOT ((NEW.entity_kind='project' AND EXISTS(SELECT 1 FROM practice_projects_work WHERE id=NEW.entity_id AND revision=NEW.revision AND reason=NEW.reason))
 OR (NEW.entity_kind='template' AND EXISTS(SELECT 1 FROM practice_project_templates WHERE id=NEW.entity_id AND revision=NEW.revision AND reason=NEW.reason))
 OR (NEW.entity_kind='step' AND EXISTS(SELECT 1 FROM practice_project_steps WHERE id=NEW.entity_id AND revision=NEW.revision AND reason=NEW.reason)))
BEGIN SELECT RAISE(ABORT,'practice_project_guard'); END;
CREATE TRIGGER practice_project_versions_no_update BEFORE UPDATE ON practice_project_versions BEGIN SELECT RAISE(ABORT,'practice_project_immutable'); END;
CREATE TRIGGER practice_project_versions_no_delete BEFORE DELETE ON practice_project_versions BEGIN SELECT RAISE(ABORT,'practice_project_immutable'); END;
