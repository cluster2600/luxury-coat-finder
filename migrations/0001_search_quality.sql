-- Search quality, alerts and single-owner data.
-- Apply with: npx wrangler d1 migrations apply luxury-coat-finder --remote

-- NULL = unknown, 1 = coat, 0 = not a coat (hidden from search)
ALTER TABLE products ADD COLUMN is_coat INTEGER;
-- When the detail page was last read (NULL = only the search card is known)
ALTER TABLE products ADD COLUMN enriched_at DATETIME;
-- Current price converted to CHF (refreshed by maintenance with daily ECB rates)
ALTER TABLE products ADD COLUMN price_chf_cents INTEGER;

CREATE INDEX IF NOT EXISTS idx_products_price_chf ON products(price_chf_cents);
CREATE INDEX IF NOT EXISTS idx_products_enriched ON products(enriched_at);
CREATE INDEX IF NOT EXISTS idx_products_last_seen ON products(last_seen_at);

CREATE TABLE IF NOT EXISTS alerts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,            -- new_match, price_drop, sold
    product_id TEXT,
    message TEXT NOT NULL,
    dedupe_key TEXT NOT NULL UNIQUE,
    created_at DATETIME NOT NULL,
    read_at DATETIME,
    notified_at DATETIME
);
CREATE INDEX IF NOT EXISTS idx_alerts_user_created ON alerts(user_id, created_at DESC);

-- One preferences row and one save per product for the owner.
CREATE UNIQUE INDEX IF NOT EXISTS idx_user_preferences_user ON user_preferences(user_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_saved_products_user_product ON saved_products(user_id, product_id);

-- Only platforms with working scrapers stay active. The others had no card
-- selectors, so their jobs sat in "pending" forever.
UPDATE platforms SET is_active = 0
WHERE id NOT IN ('vestiaire', 'grailed', 'vinted', 'sanpetuna');

-- Jobs that were never picked up (started_at is an ISO-8601 string).
UPDATE scrape_jobs
SET status = 'failed', error_message = 'Stale: never picked up', completed_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
WHERE status IN ('pending', 'running')
  AND started_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-2 hours');
