-- Daily AI usage per visitor, so the free credits can't be drained
CREATE TABLE IF NOT EXISTS ai_usage (
  day DATE NOT NULL,
  who TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, who, kind)
);

-- Test groups made while building: keep them out of counts and the board
UPDATE recaps SET is_sample = true, listed = false WHERE group_name LIKE 'GCW Test%';
