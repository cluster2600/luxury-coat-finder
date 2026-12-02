-- Vectorize (index lcf-listings) bookkeeping and cross-platform duplicates.
ALTER TABLE products ADD COLUMN embedded_at DATETIME;
ALTER TABLE products ADD COLUMN duplicate_of TEXT;   -- id of the listing this one duplicates
CREATE INDEX IF NOT EXISTS idx_products_duplicate_of ON products(duplicate_of);
