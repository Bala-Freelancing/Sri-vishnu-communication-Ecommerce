-- Module 19: the top banner on the home page, run from admin.
-- Each slide is either a picture the owner uploads ("post") or a product, filled in from the product.
-- A new table only: the previous release never reads it. With no live slide the store shows
-- the shop's own category banners, as before.
CREATE TABLE hero_slides (
  id             INTEGER PRIMARY KEY,
  -- Client-generated idempotency key: saving the same form twice returns the first result.
  uid            TEXT    NOT NULL UNIQUE CHECK (length(uid) BETWEEN 8 AND 64),
  kind           TEXT    NOT NULL CHECK (kind IN ('post', 'product')),
  -- Deleting a product removes its slide with it.
  product_id     INTEGER REFERENCES products (id) ON DELETE CASCADE,
  -- R2 object names ("<32 hex>.jpg|png|webp"); '' means none. The tall picture is for phones.
  image_key      TEXT    NOT NULL DEFAULT '' CHECK (image_key = '' OR (length(image_key) BETWEEN 36 AND 37 AND substr(image_key, 33, 1) = '.')),
  image_tall_key TEXT    NOT NULL DEFAULT '' CHECK (image_tall_key = '' OR (length(image_tall_key) BETWEEN 36 AND 37 AND substr(image_tall_key, 33, 1) = '.')),
  image_alt      TEXT    NOT NULL DEFAULT '' CHECK (length(image_alt) <= 160),
  -- Words on the slide. A product slide falls back to the product's own name and tagline.
  headline       TEXT    NOT NULL DEFAULT '' CHECK (length(headline) <= 80),
  subtext        TEXT    NOT NULL DEFAULT '' CHECK (length(subtext) <= 160),
  button_label   TEXT    NOT NULL DEFAULT '' CHECK (length(button_label) <= 30),
  -- A page on this site ("/category/mobiles"); '' means the picture is not a link. Posts only.
  link           TEXT    NOT NULL DEFAULT '' CHECK (length(link) <= 200 AND (link = '' OR (substr(link, 1, 1) = '/' AND substr(link, 2, 1) <> '/'))),
  position       INTEGER NOT NULL,
  is_active      INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  show_from      INTEGER,
  show_until     INTEGER,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL,
  CHECK (show_from IS NULL OR show_until IS NULL OR show_until > show_from),
  CHECK ((kind = 'post' AND image_key <> '' AND product_id IS NULL) OR (kind = 'product' AND product_id IS NOT NULL AND link = ''))
) STRICT;

-- The store reads live slides in the owner's order.
CREATE INDEX idx_hero_slides_store ON hero_slides (is_active, position);
CREATE INDEX idx_hero_slides_product ON hero_slides (product_id);
