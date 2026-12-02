-- Coat length from the main photo (Marqo FashionSigLIP, lcf-fashion-model Worker).
-- Only a "short" verdict is acted on (cut = 'short'): 6/6 precise on 32 measured
-- listings, while mid and long are often confused.
ALTER TABLE products ADD COLUMN photo_length TEXT;
ALTER TABLE products ADD COLUMN photo_length_checked_at DATETIME;
