-- Restore search-card prices overwritten by the detail-page price parser.
-- Price history started on 30.11/01.12.2026; for every listing the first
-- entry is the card price (saved before the page was read), and later entries
-- were the parser picking up shipping costs or other listings' prices
-- (e.g. a $1,020 Grailed coat stored as $23). Sanpetuna has no cards: its
-- first price comes from the page and stays.
-- price_chf_cents is recomputed by the next maintenance run.

UPDATE products
SET price_current_cents = (SELECT h.price_cents FROM price_history h WHERE h.product_id = products.id ORDER BY h.recorded_at LIMIT 1),
    price_currency = (SELECT h.currency FROM price_history h WHERE h.product_id = products.id ORDER BY h.recorded_at LIMIT 1),
    price_original_cents = (SELECT h.price_cents FROM price_history h WHERE h.product_id = products.id ORDER BY h.recorded_at LIMIT 1),
    discount_pct = 0
WHERE platform_id <> 'sanpetuna'
  AND (SELECT COUNT(*) FROM price_history h WHERE h.product_id = products.id) > 1;

DELETE FROM price_history
WHERE product_id NOT LIKE 'sanpetuna:%'
  AND recorded_at > (SELECT MIN(h2.recorded_at) FROM price_history h2 WHERE h2.product_id = price_history.product_id);
