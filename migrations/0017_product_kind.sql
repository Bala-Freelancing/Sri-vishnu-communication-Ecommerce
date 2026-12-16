-- Module 29: the kind of product inside its category (Audio, Smartwatches, Air fryers), set in admin,
-- instead of guessing it from words in the name. '' means no kind (most categories have none).
-- Added with a default, so the previous release (which never reads or sets it) keeps working.
ALTER TABLE products ADD COLUMN kind TEXT NOT NULL DEFAULT '' CHECK (kind IN ('', 'audio', 'smartwatches', 'air-fryers'));

-- Fill it from the word rule the store used until now, so every list shows the same products.
UPDATE products SET kind = CASE WHEN (name || ' ' || tagline) LIKE '%watch%' THEN 'smartwatches' ELSE 'audio' END
WHERE category_id = (SELECT id FROM categories WHERE slug = 'audio-wearables');
UPDATE products SET kind = 'air-fryers'
WHERE category_id = (SELECT id FROM categories WHERE slug = 'kitchen-appliances') AND (name || ' ' || tagline) LIKE '%air fryer%';

-- Lists filter published products by category and kind, and by brand.
CREATE INDEX idx_products_list ON products (status, category_id, kind);
CREATE INDEX idx_products_brand ON products (brand);
