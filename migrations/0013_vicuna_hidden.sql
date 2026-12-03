-- Vicuña read on a label of a listing whose seller never mentioned it.
ALTER TABLE products ADD COLUMN vicuna_hidden INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_products_vicuna_hidden ON products(vicuna_hidden) WHERE vicuna_hidden = 1;

UPDATE products SET vicuna_hidden = 1
WHERE json_valid(label_corrections) AND EXISTS (
  SELECT 1 FROM json_each(products.label_corrections) c
  WHERE json_extract(c.value, '$.field') = 'materials'
    AND json_extract(c.value, '$.to.vicuna') IS NOT NULL
    AND json_extract(c.value, '$.from.vicuna') IS NULL
);
