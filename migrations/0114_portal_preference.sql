CREATE TABLE portal_preferences(
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 preferred_name TEXT NOT NULL CHECK(length(preferred_name)<=60)
);
