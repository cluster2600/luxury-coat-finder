-- Coat style for the filters: closure ('double' | 'single') and belt (1/0).
-- Read from the listing text first, from the photos when the text is silent.
ALTER TABLE products ADD COLUMN closure TEXT;
ALTER TABLE products ADD COLUMN belted INTEGER;
ALTER TABLE products ADD COLUMN style_source TEXT; -- 'text' | 'photo'
ALTER TABLE products ADD COLUMN style_checked_at DATETIME;
CREATE INDEX IF NOT EXISTS idx_products_closure ON products(closure);
