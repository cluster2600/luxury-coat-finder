-- Keep the seller's claims distinct from conclusions drawn from photographs.
ALTER TABLE products ADD COLUMN seller_facts TEXT;
ALTER TABLE products ADD COLUMN enrich_queued_at TEXT;
ALTER TABLE products ADD COLUMN suit_set TEXT;
ALTER TABLE products ADD COLUMN armani_date TEXT;
ALTER TABLE products ADD COLUMN label_status TEXT;
ALTER TABLE products ADD COLUMN label_failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN review_reason TEXT;
ALTER TABLE products ADD COLUMN comparable_cents INTEGER;
ALTER TABLE products ADD COLUMN comparable_count INTEGER;
ALTER TABLE products ADD COLUMN gallery_version INTEGER NOT NULL DEFAULT 0;
ALTER TABLE user_preferences ADD COLUMN suit_alert TEXT NOT NULL DEFAULT 'long';
ALTER TABLE user_preferences ADD COLUMN suit_double INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_suit_fit ON products(garment, is_active, is_sold, size_eu, size_length);
CREATE INDEX idx_active_prices ON products(is_active, is_sold, price_chf_cents, id);

-- Prior scores may have come from seller text alone. Rebuild from evidence in maintenance.
UPDATE products SET hidden_gem_score = NULL, hidden_gem_reasons = NULL
WHERE hidden_gem_score IS NOT NULL;
