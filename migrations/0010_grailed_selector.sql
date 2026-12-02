-- Grailed replaced its "UserItem_root__x" classes with CSS-module hashes
-- ("Ok0BZq_root"). Select the card by its structure instead: the wrapper div
-- whose direct child is the listing link (it also holds the price).
UPDATE platforms
SET selector_config = '{"productCard":"div:has(> a[href*=\"/listings/\"])"}'
WHERE id = 'grailed';
