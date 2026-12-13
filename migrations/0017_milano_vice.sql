-- "G. Armani exclusive for MILANO VICE" boutique label, read in the photos.
ALTER TABLE products ADD COLUMN milano_vice INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_products_milano_vice ON products(milano_vice) WHERE milano_vice = 1;

-- Backfill from label transcriptions already stored.
UPDATE products SET milano_vice = 1
WHERE json_valid(label_facts) AND (
  LOWER(COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%milano%vice%'
  OR LOWER(COALESCE(json_extract(label_facts, '$.composition_text'), '')) LIKE '%milano%vice%'
  OR LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%milano%vice%'
);

-- Armani listings get re-read with a prompt that looks for this label
-- (and the maintenance queue now prioritises them, black coats included).
UPDATE products SET label_checked_at = NULL
WHERE is_active = 1 AND is_sold = 0
  AND (LOWER(COALESCE(title, '')) LIKE '%armani%' OR LOWER(COALESCE(brand, '')) LIKE '%armani%');
