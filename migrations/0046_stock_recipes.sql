-- Internal production recipes. This register has no triggers or writes to stock_moves.
-- Article references and quantities are explicit; a recipe is a one-level
-- simulation model, not a production document, cost calculation or posting.
CREATE TABLE stock_recipes (
 id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id), client_id TEXT NOT NULL REFERENCES clients(id),
 title TEXT NOT NULL CHECK(length(title) BETWEEN 1 AND 120), title_key TEXT NOT NULL CHECK(length(title_key)>0),
 output_product_id TEXT NOT NULL REFERENCES stock_products(id),
 output_quantity INTEGER NOT NULL CHECK(typeof(output_quantity)='integer' AND output_quantity BETWEEN 1 AND 999999999),
 inputs TEXT NOT NULL CHECK(json_valid(inputs) AND json_type(inputs)='array' AND json_array_length(inputs) BETWEEN 1 AND 20),
 created_by TEXT NOT NULL REFERENCES users(id), changed_by TEXT NOT NULL REFERENCES users(id), revision TEXT NOT NULL,
 reason TEXT NOT NULL DEFAULT '' CHECK(length(reason)<=180), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, archived_at TEXT,
 UNIQUE(workspace_id,client_id,title_key)
);
CREATE INDEX stock_recipes_scope ON stock_recipes(workspace_id,client_id,archived_at,title_key,id);
CREATE TABLE stock_recipe_versions (
 recipe_id TEXT NOT NULL REFERENCES stock_recipes(id), revision TEXT NOT NULL UNIQUE,
 version_no INTEGER NOT NULL CHECK(version_no BETWEEN 1 AND 50), changed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 reason TEXT NOT NULL CHECK(length(reason)<=180), snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND json_type(snapshot)='object'),
 PRIMARY KEY(recipe_id,version_no)
);
CREATE TRIGGER stock_recipe_insert BEFORE INSERT ON stock_recipes WHEN
 NEW.reason<>'' OR NEW.archived_at IS NOT NULL OR NEW.changed_by<>NEW.created_by
 OR NOT EXISTS(SELECT 1 FROM clients c WHERE c.id=NEW.client_id AND c.workspace_id=NEW.workspace_id)
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.created_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM stock_recipes WHERE workspace_id=NEW.workspace_id AND client_id=NEW.client_id)>=50
BEGIN SELECT RAISE(ABORT,'stock_recipe_guard'); END;
CREATE TRIGGER stock_recipe_products_insert BEFORE INSERT ON stock_recipes WHEN
 NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=NEW.output_product_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)
 OR EXISTS(SELECT 1 FROM json_each(NEW.inputs) j WHERE CASE WHEN j.type<>'object' THEN 1 ELSE
 (SELECT count(*) FROM json_each(j.value))<>2 OR json_type(j.value,'$.product_id') IS NOT 'text'
 OR json_type(j.value,'$.quantity') IS NOT 'integer' OR json_extract(j.value,'$.quantity') NOT BETWEEN 1 AND 999999999
 OR json_extract(j.value,'$.product_id')=NEW.output_product_id
 OR NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=json_extract(j.value,'$.product_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)
 END)
 OR (SELECT count(DISTINCT json_extract(j.value,'$.product_id')) FROM json_each(NEW.inputs) j WHERE j.type='object')<>json_array_length(NEW.inputs)
BEGIN SELECT RAISE(ABORT,'stock_recipe_guard'); END;
CREATE TRIGGER stock_recipe_update BEFORE UPDATE ON stock_recipes WHEN
 OLD.archived_at IS NOT NULL OR NEW.id<>OLD.id OR NEW.workspace_id<>OLD.workspace_id OR NEW.client_id<>OLD.client_id
 OR NEW.created_by<>OLD.created_by OR NEW.created_at<>OLD.created_at OR NEW.revision=OLD.revision OR length(trim(NEW.reason))=0
 OR (NEW.archived_at IS NOT NULL AND (NEW.title<>OLD.title OR NEW.title_key<>OLD.title_key OR NEW.output_product_id<>OLD.output_product_id OR NEW.output_quantity<>OLD.output_quantity OR NEW.inputs<>OLD.inputs))
 OR NOT EXISTS(SELECT 1 FROM users u WHERE u.id=NEW.changed_by AND u.workspace_id=NEW.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
 OR (SELECT count(*) FROM stock_recipe_versions WHERE recipe_id=OLD.id)>=CASE WHEN NEW.archived_at IS NULL THEN 49 ELSE 50 END
BEGIN SELECT RAISE(ABORT,'stock_recipe_guard'); END;
CREATE TRIGGER stock_recipe_products_update BEFORE UPDATE OF output_product_id,output_quantity,inputs ON stock_recipes WHEN
 NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=NEW.output_product_id AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)
 OR EXISTS(SELECT 1 FROM json_each(NEW.inputs) j WHERE CASE WHEN j.type<>'object' THEN 1 ELSE
 (SELECT count(*) FROM json_each(j.value))<>2 OR json_type(j.value,'$.product_id') IS NOT 'text'
 OR json_type(j.value,'$.quantity') IS NOT 'integer' OR json_extract(j.value,'$.quantity') NOT BETWEEN 1 AND 999999999
 OR json_extract(j.value,'$.product_id')=NEW.output_product_id
 OR NOT EXISTS(SELECT 1 FROM stock_products p WHERE p.id=json_extract(j.value,'$.product_id') AND p.workspace_id=NEW.workspace_id AND p.client_id=NEW.client_id)
 END)
 OR (SELECT count(DISTINCT json_extract(j.value,'$.product_id')) FROM json_each(NEW.inputs) j WHERE j.type='object')<>json_array_length(NEW.inputs)
BEGIN SELECT RAISE(ABORT,'stock_recipe_guard'); END;
CREATE TRIGGER stock_recipe_initial AFTER INSERT ON stock_recipes BEGIN
 INSERT INTO stock_recipe_versions(recipe_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,1,NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'title',NEW.title,'output_product_id',NEW.output_product_id,'output_quantity',NEW.output_quantity,'inputs',json(NEW.inputs),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER stock_recipe_history AFTER UPDATE ON stock_recipes BEGIN
 INSERT INTO stock_recipe_versions(recipe_id,revision,version_no,reason,snapshot) VALUES(NEW.id,NEW.revision,(SELECT count(*)+1 FROM stock_recipe_versions WHERE recipe_id=NEW.id),NEW.reason,
 json_object('id',NEW.id,'client_id',NEW.client_id,'title',NEW.title,'output_product_id',NEW.output_product_id,'output_quantity',NEW.output_quantity,'inputs',json(NEW.inputs),'revision',NEW.revision,'archived_at',NEW.archived_at,'created_at',NEW.created_at,'updated_at',NEW.updated_at));
END;
CREATE TRIGGER stock_recipe_no_delete BEFORE DELETE ON stock_recipes BEGIN SELECT RAISE(ABORT,'stock_recipe_immutable'); END;
CREATE TRIGGER stock_recipe_version_no_update BEFORE UPDATE ON stock_recipe_versions BEGIN SELECT RAISE(ABORT,'stock_recipe_immutable'); END;
CREATE TRIGGER stock_recipe_version_no_delete BEFORE DELETE ON stock_recipe_versions BEGIN SELECT RAISE(ABORT,'stock_recipe_immutable'); END;
