-- Keep retries separate from product evidence. The alerts join already uses
-- D1's 100 result columns; store only the latest gallery's counters here.
CREATE TABLE discovery_attempts (
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('style', 'saved')),
  gallery_version INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  attempted_at TEXT NOT NULL,
  PRIMARY KEY (product_id, kind)
);

-- Only new, opted-in alerts enter the delivery queue.
ALTER TABLE alerts ADD COLUMN notify_after TEXT;
ALTER TABLE alerts ADD COLUMN notify_attempts INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_alerts_pending ON alerts(notify_after, id) WHERE notify_after IS NOT NULL;

CREATE TABLE market_progress (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_product TEXT NOT NULL
);
