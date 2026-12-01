-- One-off cleanup after moving searches into men's sections (0002).

-- Vinted listings found by the old whole-site search with no gender signal were
-- mostly womenswear. Hide them; any that show up in the men's catalogue search
-- are re-activated (and marked menswear) when the card is saved again.
UPDATE products SET is_active = 0
WHERE platform_id = 'vinted' AND gender IS NULL AND is_active = 1
  AND id NOT IN (SELECT product_id FROM saved_products);

-- Listings whose detail page was a 404 had their title replaced by it.
UPDATE products
SET is_active = 0,
    is_sold = 1,
    title = CASE
      WHEN platform_id = 'vinted' AND instr(url, external_id || '-') > 0
        THEN TRIM(REPLACE(substr(url, instr(url, external_id || '-') + length(external_id) + 1), '-', ' '))
      ELSE title
    END
WHERE title IN ('Page not found', 'Not found', '404');
