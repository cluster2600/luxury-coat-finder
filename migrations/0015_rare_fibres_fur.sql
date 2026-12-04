-- Rare fibres: yak, guanaco, qiviut (musk ox), llama.
ALTER TABLE products ADD COLUMN material_yak_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN material_guanaco_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN material_qiviut_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN material_llama_pct INTEGER NOT NULL DEFAULT 0;

-- Fur on the collar or inside the coat. NULL = not known.
ALTER TABLE products ADD COLUMN fur_collar INTEGER;
ALTER TABLE products ADD COLUMN fur_lining INTEGER;
ALTER TABLE products ADD COLUMN fur_kind TEXT;
CREATE INDEX IF NOT EXISTS idx_products_fur ON products(fur_collar, fur_lining);

-- The photo style check now also looks for fur: run it again on live candidates.
UPDATE products SET style_checked_at = NULL WHERE is_active = 1 AND is_sold = 0;
