-- Module 2: the product catalogue.
-- Categories are fixed (seeded below). Products have variants (RAM + storage,
-- each with its own price and stock), colours, and photos.
-- All money is integer paise; all timestamps are integer milliseconds UTC.

CREATE TABLE categories (
  id       INTEGER PRIMARY KEY,
  slug     TEXT    NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 40),
  name     TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  blurb    TEXT    NOT NULL DEFAULT '' CHECK (length(blurb) <= 160),
  position INTEGER NOT NULL
) STRICT;

INSERT INTO categories (id, slug, name, blurb, position) VALUES
  (1, 'mobiles',          'Mobiles',           'Redmi, POCO and Xiaomi phones',              1),
  (2, 'tablets',          'Tablets',           'Redmi Pad and Xiaomi Pad',                   2),
  (3, 'smart-tvs',        'Smart TVs',         'Xiaomi Smart TVs in every screen size',      3),
  (4, 'audio-wearables',  'Audio & wearables', 'Earbuds, speakers, smart bands and watches', 4);

CREATE TABLE products (
  id           INTEGER PRIMARY KEY,
  -- Client-generated idempotency key: saving the same form twice returns the first result.
  uid          TEXT    NOT NULL UNIQUE CHECK (length(uid) BETWEEN 8 AND 64),
  slug         TEXT    NOT NULL UNIQUE CHECK (length(slug) BETWEEN 1 AND 90),
  name         TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  category_id  INTEGER NOT NULL REFERENCES categories (id),
  brand        TEXT    NOT NULL DEFAULT 'Xiaomi' CHECK (length(brand) BETWEEN 1 AND 40),
  tagline      TEXT    NOT NULL DEFAULT '' CHECK (length(tagline) <= 160),
  description  TEXT    NOT NULL DEFAULT '' CHECK (length(description) <= 4000),
  -- JSON array of short strings, and JSON array of {"label","value"} rows.
  -- Validated by the API (shared/catalogue.ts) and checked to be valid JSON here.
  highlights   TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(highlights) AND json_type(highlights) = 'array'),
  specs        TEXT    NOT NULL DEFAULT '[]' CHECK (json_valid(specs) AND json_type(specs) = 'array'),
  -- Only 'published' products appear in the store.
  status       TEXT    NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_products_store ON products (status, category_id, updated_at DESC);

CREATE TABLE product_variants (
  id          INTEGER PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products (id),
  -- What the customer picks, e.g. "8 GB + 128 GB" or "55 inch".
  label       TEXT    NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  mrp_paise   INTEGER NOT NULL CHECK (mrp_paise > 0 AND mrp_paise <= 100000000),
  -- Selling price. Lower than the MRP means an offer; equal means no offer.
  price_paise INTEGER NOT NULL CHECK (price_paise > 0 AND price_paise <= mrp_paise),
  stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0 AND stock <= 100000),
  position    INTEGER NOT NULL DEFAULT 0,
  -- Hidden variants are kept (history) but not shown or sold.
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  updated_at  INTEGER NOT NULL,
  UNIQUE (product_id, label)
) STRICT;
CREATE INDEX idx_variants_product ON product_variants (product_id, position);

CREATE TABLE product_colours (
  id         INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products (id),
  name       TEXT    NOT NULL CHECK (length(name) BETWEEN 1 AND 40),
  -- Swatch shown beside the name, "#rrggbb", or '' for none.
  swatch     TEXT    NOT NULL DEFAULT '' CHECK (swatch = '' OR (length(swatch) = 7 AND substr(swatch, 1, 1) = '#' AND substr(swatch, 2) NOT GLOB '*[^0-9a-fA-F]*')),
  position   INTEGER NOT NULL DEFAULT 0,
  UNIQUE (product_id, name)
) STRICT;
CREATE INDEX idx_colours_product ON product_colours (product_id, position);

CREATE TABLE product_images (
  id         INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products (id),
  -- NULL: shown for every colour. Otherwise only when that colour is chosen.
  colour_id  INTEGER REFERENCES product_colours (id),
  -- Site path ("/media/...") or an https link. Photo storage is added with the admin photo upload.
  src        TEXT    NOT NULL CHECK (length(src) BETWEEN 2 AND 300 AND (substr(src, 1, 1) = '/' OR substr(src, 1, 8) = 'https://')),
  alt        TEXT    NOT NULL DEFAULT '' CHECK (length(alt) <= 160),
  position   INTEGER NOT NULL DEFAULT 0
) STRICT;
CREATE INDEX idx_images_product ON product_images (product_id, position);
