-- Menswear / long-coat filtering and men's-coat search URLs.

-- 'men' | 'women' | 'unisex' | NULL (unknown)
ALTER TABLE products ADD COLUMN gender TEXT;
-- 'short' | 'long' | NULL (unknown)
ALTER TABLE products ADD COLUMN cut TEXT;

CREATE INDEX IF NOT EXISTS idx_products_gender_cut ON products(gender, cut);

-- Search inside each platform's men's section, not the whole site.
-- Grailed ignores `q`; its own search box uses `query`.
UPDATE platforms SET search_url_template = 'https://www.vestiairecollective.com/men-clothing/coats/?q={query}' WHERE id = 'vestiaire';
UPDATE platforms SET search_url_template = 'https://www.grailed.com/shop?query={query}' WHERE id = 'grailed';
UPDATE platforms SET search_url_template = 'https://www.vinted.com/catalog/5-men?search_text={query}' WHERE id = 'vinted';
