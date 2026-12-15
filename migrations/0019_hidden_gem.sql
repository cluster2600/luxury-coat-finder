-- Hidden-gem score: premium label truth (brand/fibre read from the photos)
-- versus what the ad claimed. Set by the label reader; backfilled by
-- maintenance for listings read before scoring existed.
ALTER TABLE products ADD COLUMN hidden_gem_score REAL;
ALTER TABLE products ADD COLUMN hidden_gem_reasons TEXT;
CREATE INDEX IF NOT EXISTS idx_products_hidden_gem ON products(hidden_gem_score);
