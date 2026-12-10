-- Module 12: the owner picks the home page's New arrivals row by hand.
-- Additive only: the previous release ignores the new column.

-- Place in the New arrivals row (1 = first). NULL = not picked. When no published
-- product is picked, the store shows the newest products instead.
ALTER TABLE products ADD COLUMN new_arrival_position INTEGER;
CREATE INDEX idx_products_new_arrival ON products (new_arrival_position) WHERE new_arrival_position IS NOT NULL;
