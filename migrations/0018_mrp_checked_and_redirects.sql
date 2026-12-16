-- Module 31: two final corrections before launch.

-- 1. Is a version's MRP one the owner entered or checked, or the starter catalogue's researched figure?
-- 1 = shown with its strike-through and "% off"; 0 = the store shows only the selling price, so no
-- discount is claimed from an MRP nobody has checked. Default 1, so the previous release (which never
-- sets it) keeps working and every version the owner adds counts as checked.
ALTER TABLE product_variants ADD COLUMN mrp_checked INTEGER NOT NULL DEFAULT 1 CHECK (mrp_checked IN (0, 1));

-- Starter-catalogue versions of products the owner has never saved hold researched MRPs.
UPDATE product_variants SET mrp_checked = 0
 WHERE product_id IN (SELECT id FROM products WHERE uid LIKE 'starter-%')
   AND NOT EXISTS (SELECT 1 FROM audit_log a WHERE a.action = 'product.updated' AND a.user_id IS NOT NULL AND json_extract(a.details, '$.id') = product_variants.product_id);

-- 2. Old product addresses keep working: /products/<old> answers with a permanent redirect.
CREATE TABLE product_redirects (
  old_slug TEXT PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products (id),
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_product_redirects_product ON product_redirects (product_id);

-- The owner's Xiaomi 17T was saved with the address /products/products. It becomes
-- /products/xiaomi-17t, and the old address redirects to it. Nothing happens where that product
-- is not there (or the new address is already taken), so this is safe on every database.
INSERT INTO product_redirects (old_slug, product_id, created_at)
SELECT 'products', id, CAST(strftime('%s', 'now') AS INTEGER) * 1000 FROM products
 WHERE slug = 'products' AND name = 'Xiaomi 17T'
   AND NOT EXISTS (SELECT 1 FROM products WHERE slug = 'xiaomi-17t');
UPDATE products SET slug = 'xiaomi-17t', updated_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE slug = 'products' AND name = 'Xiaomi 17T'
   AND EXISTS (SELECT 1 FROM product_redirects WHERE old_slug = 'products' AND product_redirects.product_id = products.id);
INSERT INTO audit_log (created_at, user_id, action, ip, user_agent, details)
SELECT CAST(strftime('%s', 'now') AS INTEGER) * 1000, NULL, 'product.updated', NULL, NULL,
       json_object('id', id, 'changes', json_object('slug', json_array('products', 'xiaomi-17t')), 'source', 'migration 0018')
  FROM products WHERE slug = 'xiaomi-17t' AND EXISTS (SELECT 1 FROM product_redirects WHERE old_slug = 'products' AND product_redirects.product_id = products.id);
