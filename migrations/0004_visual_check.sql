-- Photo check (Workers AI vision) results.
ALTER TABLE products ADD COLUMN visual_facts TEXT;        -- JSON from visualCheck()
ALTER TABLE products ADD COLUMN visual_checked_at DATETIME;
