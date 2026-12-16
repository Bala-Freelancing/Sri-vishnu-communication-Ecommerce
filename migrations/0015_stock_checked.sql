-- Module 22: is a version's stock a real count, or the starter catalogue's placeholder?
-- 1 = the owner set or confirmed it in admin; 0 = placeholder, shown on the store as
-- "Check showroom availability" (it still limits how many can be ordered).
-- Added with a default of 1, so the previous release (which never sets it) keeps working and
-- anything it adds counts as entered by the owner.
ALTER TABLE product_variants ADD COLUMN stock_checked INTEGER NOT NULL DEFAULT 1 CHECK (stock_checked IN (0, 1));

-- Starter-catalogue versions still holding the placeholder 5, whose stock the owner has never
-- changed on the Stock page and whose product the owner has never saved, are placeholders.
UPDATE product_variants SET stock_checked = 0
 WHERE stock = 5
   AND product_id IN (SELECT id FROM products WHERE uid LIKE 'starter-%')
   AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'stock.updated' AND json_extract(a.details, '$.variantId') = product_variants.id)
   AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'product.updated' AND a.user_id IS NOT NULL AND json_extract(a.details, '$.id') = product_variants.product_id);
