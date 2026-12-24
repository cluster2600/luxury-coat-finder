-- A photo number beside a model summary does not tell us which words
-- were actually visible. Retain these old claims for review, outside the
-- searchable evidence, and let the normal bounded queue reread the photos.
ALTER TABLE product_legacy_details ADD COLUMN label_snapshot TEXT;
INSERT INTO product_legacy_details (product_id, label_snapshot)
SELECT id, json_object(
  'facts', json(label_facts), 'corrections', json(label_corrections),
  'checked_at', label_checked_at, 'gallery_version', gallery_version,
  'vicuna_hidden', vicuna_hidden, 'milano_vice', milano_vice
)
FROM products
WHERE label_facts IS NOT NULL AND json_type(label_facts, '$.readings') IS NULL
  AND (json_array_length(label_facts, '$.photos') > 0 OR json_array_length(label_corrections) > 0
    OR coalesce(json_extract(label_facts, '$.brand_text'), json_extract(label_facts, '$.composition_text'),
      json_extract(label_facts, '$.size_text'), nullif(json_extract(label_facts, '$.text'), '')) IS NOT NULL)
ON CONFLICT(product_id) DO UPDATE SET label_snapshot = excluded.label_snapshot;

-- Undo only values still equal to the recorded correction. A subsequent
-- seller edit must survive. An explicitly null original brand is meaningful.
WITH changes AS (
  SELECT product_id, json_group_object(json_extract(c.value, '$.field'), json(c.value)) AS delta
  FROM product_legacy_details, json_each(label_snapshot, '$.corrections') c
  WHERE json_extract(c.value, '$.field') IN ('brand', 'size_eu', 'size_length', 'gender')
    AND json_type(c.value, '$.from') IS NOT NULL
  GROUP BY product_id
)
UPDATE products SET
  brand = iif(brand = json_extract(delta, '$.brand.to'), json_extract(delta, '$.brand.from'), brand),
  size_eu = iif(size_eu = json_extract(delta, '$.size_eu.to'), json_extract(delta, '$.size_eu.from'), size_eu),
  size_length = iif(size_length = json_extract(delta, '$.size_length.to'), json_extract(delta, '$.size_length.from'), size_length),
  gender = iif(gender = json_extract(delta, '$.gender.to'), json_extract(delta, '$.gender.from'), gender)
FROM changes WHERE products.id = changes.product_id;

-- Material snapshots are sparse: absence denotes zero, -1 means mentioned.
WITH fabrics AS (
  SELECT product_id, json_extract(c.value, '$.from') AS original, json_extract(c.value, '$.to') AS corrected
  FROM product_legacy_details, json_each(label_snapshot, '$.corrections') c
  WHERE json_extract(c.value, '$.field') = 'materials'
    AND json_type(c.value, '$.from') = 'object' AND json_type(c.value, '$.to') = 'object'
)
UPDATE products SET
  material_cashmere_pct = iif(material_cashmere_pct = coalesce(json_extract(corrected, '$.cashmere'), 0),
    coalesce(json_extract(original, '$.cashmere'), 0), material_cashmere_pct),
  material_alpaca_pct = iif(material_alpaca_pct = coalesce(json_extract(corrected, '$.alpaca'), 0),
    coalesce(json_extract(original, '$.alpaca'), 0), material_alpaca_pct),
  material_camel_hair_pct = iif(material_camel_hair_pct = coalesce(json_extract(corrected, '$.camel_hair'), 0),
    coalesce(json_extract(original, '$.camel_hair'), 0), material_camel_hair_pct),
  material_vicuna_pct = iif(material_vicuna_pct = coalesce(json_extract(corrected, '$.vicuna'), 0),
    coalesce(json_extract(original, '$.vicuna'), 0), material_vicuna_pct),
  material_yak_pct = iif(material_yak_pct = coalesce(json_extract(corrected, '$.yak'), 0),
    coalesce(json_extract(original, '$.yak'), 0), material_yak_pct),
  material_guanaco_pct = iif(material_guanaco_pct = coalesce(json_extract(corrected, '$.guanaco'), 0),
    coalesce(json_extract(original, '$.guanaco'), 0), material_guanaco_pct),
  material_qiviut_pct = iif(material_qiviut_pct = coalesce(json_extract(corrected, '$.qiviut'), 0),
    coalesce(json_extract(original, '$.qiviut'), 0), material_qiviut_pct),
  material_llama_pct = iif(material_llama_pct = coalesce(json_extract(corrected, '$.llama'), 0),
    coalesce(json_extract(original, '$.llama'), 0), material_llama_pct),
  material_mohair_pct = iif(material_mohair_pct = coalesce(json_extract(corrected, '$.mohair'), 0),
    coalesce(json_extract(original, '$.mohair'), 0), material_mohair_pct),
  material_wool_pct = iif(material_wool_pct = coalesce(json_extract(corrected, '$.wool'), 0),
    coalesce(json_extract(original, '$.wool'), 0), material_wool_pct),
  material_silk_pct = iif(material_silk_pct = coalesce(json_extract(corrected, '$.silk'), 0),
    coalesce(json_extract(original, '$.silk'), 0), material_silk_pct)
FROM fabrics WHERE products.id = fabrics.product_id;

UPDATE products SET
  label_facts = NULL, label_corrections = NULL, label_checked_at = NULL, label_status = NULL,
  review_reason = 'Legacy label needs a photo check', embedded_at = NULL,
  label_origin = NULL, label_origin_of_usa_fabric = 0, rl_line = NULL, rl_fit = NULL,
  vicuna_hidden = 0, milano_vice = 0, hidden_gem_score = NULL, hidden_gem_reasons = NULL,
  armani_date = NULL, comparable_count = NULL, comparable_cents = NULL
WHERE id IN (SELECT product_id FROM product_legacy_details WHERE label_snapshot IS NOT NULL);
