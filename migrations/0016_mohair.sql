-- Mohair as a first-class fibre (e.g. vintage Armani / Moessmer cloth:
-- "35% Mohair 65% pura lana"), so Armani mohair coats can be filtered,
-- scored and alerted on like cashmere or alpaca.
ALTER TABLE products ADD COLUMN material_mohair_pct INTEGER NOT NULL DEFAULT 0;

-- Stored titles/descriptions are re-parsed by maintenance, which fills the
-- new column from the listing text (no backfill needed here).
