-- Suits as a second garment category alongside coats (American Gigolo hunt).
-- garment: 'coat' (default, backfilled) or 'suit'. size_length: the L/R/S
-- suffix of a tailoring size as stated ("42L", "52 Long", "44R"), so the
-- 52-Long filter is exact instead of guessing from chest size alone.
ALTER TABLE products ADD COLUMN garment TEXT NOT NULL DEFAULT 'coat';
ALTER TABLE products ADD COLUMN size_length TEXT;
CREATE INDEX IF NOT EXISTS idx_products_garment ON products(garment);
