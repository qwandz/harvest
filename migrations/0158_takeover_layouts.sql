-- Which columns an accounting program uses in each exported list. A change adds a version; old ones stay.
CREATE TABLE takeover_layouts(
 workspace_id TEXT NOT NULL REFERENCES workspaces(id),
 program TEXT NOT NULL CHECK(length(program) BETWEEN 2 AND 80),
 part TEXT NOT NULL CHECK(part IN ('balance','partners','open','assets')),
 version INTEGER NOT NULL CHECK(version BETWEEN 1 AND 200),
 columns TEXT NOT NULL CHECK(json_valid(columns) AND length(columns)<=2000),
 actor TEXT NOT NULL REFERENCES users(id),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY(workspace_id,program,part,version)
);
CREATE TRIGGER takeover_layouts_insert BEFORE INSERT ON takeover_layouts
 WHEN NEW.version<>(SELECT coalesce(max(version),0)+1 FROM takeover_layouts WHERE workspace_id=NEW.workspace_id AND program=NEW.program AND part=NEW.part)
 BEGIN SELECT RAISE(ABORT,'takeover_guard'); END;
CREATE TRIGGER takeover_layouts_no_update BEFORE UPDATE ON takeover_layouts BEGIN SELECT RAISE(ABORT,'takeover_guard'); END;
CREATE TRIGGER takeover_layouts_no_delete BEFORE DELETE ON takeover_layouts BEGIN SELECT RAISE(ABORT,'takeover_guard'); END;
