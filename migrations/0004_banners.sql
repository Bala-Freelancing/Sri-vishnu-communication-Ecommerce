-- Module 3: home page banners (new launches, "Book now").
-- All timestamps are integer milliseconds UTC. Pictures live in the R2 bucket;
-- image_key is the object name ("<32 hex>.jpg|png|webp"), never a link.

CREATE TABLE banners (
  id          INTEGER PRIMARY KEY,
  -- Client-generated idempotency key: saving the same form twice returns the first result.
  uid         TEXT    NOT NULL UNIQUE CHECK (length(uid) BETWEEN 8 AND 64),
  headline    TEXT    NOT NULL CHECK (length(headline) BETWEEN 1 AND 80),
  subtext     TEXT    NOT NULL DEFAULT '' CHECK (length(subtext) <= 200),
  -- When the product launches (shown to customers in IST); NULL when not a launch.
  launch_at   INTEGER CHECK (launch_at IS NULL OR launch_at > 0),
  product_id  INTEGER REFERENCES products (id) ON DELETE SET NULL,
  theme       TEXT    NOT NULL DEFAULT 'light' CHECK (theme IN ('light', 'dark')),
  image_key   TEXT    NOT NULL DEFAULT '' CHECK (image_key = '' OR (length(image_key) BETWEEN 36 AND 37 AND substr(image_key, 33, 1) = '.')),
  image_alt   TEXT    NOT NULL DEFAULT '' CHECK (length(image_alt) <= 160),
  -- Owner's order, lowest first.
  position    INTEGER NOT NULL,
  -- Hidden banners are kept but never shown. Show window: NULL means no limit.
  is_active   INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  show_from   INTEGER,
  show_until  INTEGER,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  CHECK (show_from IS NULL OR show_until IS NULL OR show_until > show_from)
) STRICT;

-- The store query filters on is_active and the show window, ordered by position.
CREATE INDEX idx_banners_store ON banners (is_active, position);
CREATE INDEX idx_banners_product ON banners (product_id);
