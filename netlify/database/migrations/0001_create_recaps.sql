CREATE TABLE IF NOT EXISTS recaps (
  id TEXT PRIMARY KEY,
  stats_hash TEXT UNIQUE NOT NULL,
  group_name TEXT NOT NULL,
  year INTEGER,
  stats JSONB NOT NULL,
  ai JSONB NOT NULL,
  views INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS recaps_created_at_idx ON recaps (created_at DESC);
