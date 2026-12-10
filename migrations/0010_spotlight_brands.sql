-- Module 11: home page spotlight and the showroom's brand list.
-- Additive only: the previous release ignores the new columns.

-- Products shown in the rotating spotlight on the home page between these times
-- (integer milliseconds UTC). NULL spotlight_from = not in the spotlight;
-- NULL spotlight_until = until the owner switches it off.
ALTER TABLE products ADD COLUMN spotlight_from INTEGER;
ALTER TABLE products ADD COLUMN spotlight_until INTEGER;
CREATE INDEX idx_products_spotlight ON products (spotlight_from) WHERE spotlight_from IS NOT NULL;

-- Brands in the moving strip on the home page, comma separated, edited in Shop details.
ALTER TABLE shop_settings ADD COLUMN showroom_brands TEXT NOT NULL DEFAULT '' CHECK (length(showroom_brands) <= 600);
UPDATE shop_settings SET showroom_brands = 'Samsung, Apple, Vivo, Oppo, Realme, Xiaomi, Redmi, OnePlus, Motorola, Nothing, LG, Sony, Whirlpool, Godrej, Haier, Voltas, Daikin, Blue Star, IFB, Panasonic, Philips, boAt, JBL' WHERE id = 1 AND showroom_brands = '';
