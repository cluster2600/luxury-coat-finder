-- Working (surgeon's) cuffs: sleeve buttons through real cut buttonholes so
-- the cuff vent actually opens (docs/ralph-lauren-mens-identification.md §10).
-- 1 = working, 0 = faux (buttons sewn on a closed tube), NULL = unknown.
-- Filled from listing text by maintenance (styleFromText/detectWorkingCuffs)
-- and from photos by the style check, which only counts a visibly open vent.
ALTER TABLE products ADD COLUMN working_cuffs INTEGER;
CREATE INDEX IF NOT EXISTS idx_products_working_cuffs ON products(working_cuffs) WHERE working_cuffs = 1;

-- Rows style-checked under the old prompt never looked for cuff openings:
-- re-queue them (the style queue is gated by style_checked_at IS NULL).
UPDATE products SET style_checked_at = NULL
WHERE is_active = 1 AND is_sold = 0 AND enriched_at IS NOT NULL;
