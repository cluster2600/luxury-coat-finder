-- Label reading: what the sewn-in labels say (composition, size, brand) and
-- which listing facts were corrected from them.
ALTER TABLE products ADD COLUMN label_facts TEXT;
ALTER TABLE products ADD COLUMN label_corrections TEXT;
ALTER TABLE products ADD COLUMN label_checked_at DATETIME;
