-- Cloth lengths (e.g. vicuña fabric for a tailor), kept apart from coats.
ALTER TABLE products ADD COLUMN is_fabric INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_products_fabric ON products(is_fabric) WHERE is_fabric = 1;
