-- Ralph Lauren men's line / printed origin / fit, read off label photos
-- (docs/ralph-lauren-mens-identification.md §8). rl_line: purple_label |
-- black_label | polo | rrl | rlx | rugby | lauren | chaps, parsed from the
-- exact neck-label words. label_origin: the country on a printed
-- "Made in …" line, normalised (USA / UK / Italy / China…); the
-- of-USA-fabric flag marks "Made in Mexico of USA fabric" (sewn abroad from
-- US cloth — not USA-made). rl_fit: the fit-tab words as printed.
ALTER TABLE products ADD COLUMN rl_line TEXT;
ALTER TABLE products ADD COLUMN label_origin TEXT;
ALTER TABLE products ADD COLUMN label_origin_of_usa_fabric INTEGER NOT NULL DEFAULT 0;
ALTER TABLE products ADD COLUMN rl_fit TEXT;
CREATE INDEX IF NOT EXISTS idx_products_rl_line ON products(rl_line) WHERE rl_line IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_label_origin ON products(label_origin) WHERE label_origin IS NOT NULL;

-- Backfill origin from label transcriptions already stored (printed wording
-- only; seller titles never set a country). USA is checked with the fabric
-- qualifier excluded, then the qualifier itself is flagged.
UPDATE products SET label_origin_of_usa_fabric = 1
WHERE json_valid(label_facts) AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%of usa fabric%';
UPDATE products SET label_origin = 'Italy'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in italy%';
UPDATE products SET label_origin = 'USA'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in u.s.a.%'
   OR (label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in usa%');
UPDATE products SET label_origin = 'UK'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND (LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in england%'
    OR LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in great britain%'
    OR LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in united kingdom%'
    OR LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in u.k.%');
UPDATE products SET label_origin = 'China'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in china%';
UPDATE products SET label_origin = 'Mexico'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in mexico%';
UPDATE products SET label_origin = 'Romania'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in romania%';
UPDATE products SET label_origin = 'Portugal'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in portugal%';
UPDATE products SET label_origin = 'Vietnam'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in vietnam%';
UPDATE products SET label_origin = 'Japan'
WHERE label_origin IS NULL AND json_valid(label_facts)
  AND LOWER(COALESCE(json_extract(label_facts, '$.text'), '')) LIKE '%made in japan%';

-- Backfill the RL line from stored transcriptions, most specific first
-- (mirrors rlLineFromLabel in src/worker/services/labels.ts). Bare
-- "RALPH LAUREN" as the whole brand_text = Black Label candidate; the
-- re-read below refines anything the pattern matching gets wrong.
UPDATE products SET rl_line = CASE
    WHEN LOWER(COALESCE(json_extract(label_facts, '$.text'), '') || ' ' || COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%purple label%' THEN 'purple_label'
    WHEN LOWER(COALESCE(json_extract(label_facts, '$.text'), '') || ' ' || COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%double rl%'
      OR LOWER(COALESCE(json_extract(label_facts, '$.text'), '') || ' ' || COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%rrl%' THEN 'rrl'
    WHEN LOWER(COALESCE(json_extract(label_facts, '$.text'), '') || ' ' || COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%lauren ralph lauren%' THEN 'lauren'
    WHEN LOWER(COALESCE(json_extract(label_facts, '$.text'), '') || ' ' || COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%chaps%' THEN 'chaps'
    WHEN LOWER(COALESCE(json_extract(label_facts, '$.text'), '') || ' ' || COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%rlx%' THEN 'rlx'
    WHEN LOWER(COALESCE(json_extract(label_facts, '$.text'), '') || ' ' || COALESCE(json_extract(label_facts, '$.brand_text'), '')) LIKE '%polo%' THEN 'polo'
    WHEN LOWER(TRIM(COALESCE(json_extract(label_facts, '$.brand_text'), ''))) = 'ralph lauren' THEN 'black_label'
    ELSE NULL
  END
WHERE rl_line IS NULL AND json_valid(label_facts);

-- Ralph Lauren listings get re-read with a prompt that captures the line
-- words, the printed origin line and the fit tab (as Armani was for
-- Milano Vice in 0017).
UPDATE products SET label_checked_at = NULL
WHERE is_active = 1 AND is_sold = 0
  AND (LOWER(COALESCE(title, '')) LIKE '%ralph lauren%'
    OR LOWER(COALESCE(brand, '')) LIKE '%ralph lauren%'
    OR LOWER(COALESCE(title, '')) LIKE '%purple label%'
    OR LOWER(COALESCE(brand, '')) LIKE '%purple label%');
