-- Public, account-independent cache. Keys are from fixed source/category/page lists.
CREATE TABLE IF NOT EXISTS public_intelligence_cache (
  cache_key TEXT PRIMARY KEY,
  payload TEXT,
  refresh_after INTEGER NOT NULL DEFAULT 0,
  state TEXT NOT NULL DEFAULT 'new' CHECK(state IN ('new','pending','ok','error')),
  checked_at INTEGER,
  success_at INTEGER
);
