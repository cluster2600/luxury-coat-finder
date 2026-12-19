-- D1 allows 100 columns per table AND per result. Keep 94 on products
-- after discovery, leaving six for the owner alerts join. These optional
-- fields have no writers; preserve any historic values in a sparse table.
CREATE TABLE product_legacy_details (
  product_id TEXT PRIMARY KEY REFERENCES products(id) ON DELETE CASCADE,
  size_us TEXT, size_uk TEXT, size_it TEXT, size_fr TEXT, size_jp TEXT,
  size_measured_chest_cm REAL, size_measured_waist_cm REAL, size_measured_sleeve_cm REAL,
  size_fit TEXT, condition_notes TEXT, shipping_cost_cents INTEGER, ships_from TEXT, search_vector TEXT
);
INSERT INTO product_legacy_details
SELECT id, size_us, size_uk, size_it, size_fr, size_jp,
  size_measured_chest_cm, size_measured_waist_cm, size_measured_sleeve_cm,
  size_fit, condition_notes, shipping_cost_cents, ships_from, search_vector
FROM products
WHERE COALESCE(size_us, size_uk, size_it, size_fr, size_jp,
  size_measured_chest_cm, size_measured_waist_cm, size_measured_sleeve_cm,
  size_fit, condition_notes, shipping_cost_cents, ships_from, search_vector) IS NOT NULL;

ALTER TABLE products DROP COLUMN size_us;
ALTER TABLE products DROP COLUMN size_uk;
ALTER TABLE products DROP COLUMN size_it;
ALTER TABLE products DROP COLUMN size_fr;
ALTER TABLE products DROP COLUMN size_jp;
ALTER TABLE products DROP COLUMN size_measured_chest_cm;
ALTER TABLE products DROP COLUMN size_measured_waist_cm;
ALTER TABLE products DROP COLUMN size_measured_sleeve_cm;
ALTER TABLE products DROP COLUMN size_fit;
ALTER TABLE products DROP COLUMN condition_notes;
ALTER TABLE products DROP COLUMN shipping_cost_cents;
ALTER TABLE products DROP COLUMN ships_from;
ALTER TABLE products DROP COLUMN search_vector;
