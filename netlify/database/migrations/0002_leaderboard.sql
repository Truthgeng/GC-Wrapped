ALTER TABLE recaps ADD COLUMN IF NOT EXISTS listed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE recaps ADD COLUMN IF NOT EXISTS listed_at TIMESTAMPTZ;
ALTER TABLE recaps ADD COLUMN IF NOT EXISTS owner_hash TEXT;
ALTER TABLE recaps ADD COLUMN IF NOT EXISTS messages INTEGER NOT NULL DEFAULT 0;
ALTER TABLE recaps ADD COLUMN IF NOT EXISTS members INTEGER NOT NULL DEFAULT 0;
ALTER TABLE recaps ADD COLUMN IF NOT EXISTS busiest_day INTEGER NOT NULL DEFAULT 0;
ALTER TABLE recaps ADD COLUMN IF NOT EXISTS per_day REAL NOT NULL DEFAULT 0;
ALTER TABLE recaps ADD COLUMN IF NOT EXISTS is_sample BOOLEAN NOT NULL DEFAULT false;

UPDATE recaps SET
  messages = COALESCE((stats->'totals'->>'messages')::int, 0),
  members = COALESCE((stats->'totals'->>'members')::int, 0),
  busiest_day = COALESCE((stats->'busiestDay'->>'count')::int, 0),
  per_day = COALESCE((stats->>'perDay')::real, 0),
  is_sample = COALESCE((stats->>'sample')::boolean, false);

CREATE INDEX IF NOT EXISTS recaps_listed_messages_idx ON recaps (messages DESC) WHERE listed;
CREATE INDEX IF NOT EXISTS recaps_listed_busiest_idx ON recaps (busiest_day DESC) WHERE listed;
CREATE INDEX IF NOT EXISTS recaps_listed_views_idx ON recaps (views DESC) WHERE listed;
