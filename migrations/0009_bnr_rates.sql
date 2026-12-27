-- Public reference quotes only; no cabinet data. One shared cache and refresh lock.
CREATE TABLE IF NOT EXISTS bnr_rates_cache (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  payload TEXT,
  refresh_after INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'idle' CHECK(state IN ('idle','pending','ok','error'))
);
INSERT OR IGNORE INTO bnr_rates_cache(id) VALUES(1);
