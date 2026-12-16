-- Module 20: the daily offer pop-up, run from admin.
-- The owner lists offers ahead with show-from / until dates; the live one pops up on the store.
-- A new table only: the previous release never reads it.
CREATE TABLE daily_offers (
  id           INTEGER PRIMARY KEY,
  -- Client-generated idempotency key: saving the same form twice returns the first result.
  uid          TEXT    NOT NULL UNIQUE CHECK (length(uid) BETWEEN 8 AND 64),
  headline     TEXT    NOT NULL CHECK (length(headline) BETWEEN 1 AND 80),
  subtext      TEXT    NOT NULL DEFAULT '' CHECK (length(subtext) <= 200),
  -- An optional offer code shown on the card, e.g. "PONGAL500".
  code         TEXT    NOT NULL DEFAULT '' CHECK (length(code) <= 24),
  -- R2 object name ("<32 hex>.jpg|png|webp"); '' means no picture.
  image_key    TEXT    NOT NULL DEFAULT '' CHECK (image_key = '' OR (length(image_key) BETWEEN 36 AND 37 AND substr(image_key, 33, 1) = '.')),
  image_alt    TEXT    NOT NULL DEFAULT '' CHECK (length(image_alt) <= 160),
  -- 'none': no button; 'page': opens a page on this site; 'whatsapp': asks the shop about the offer.
  button_kind  TEXT    NOT NULL DEFAULT 'none' CHECK (button_kind IN ('none', 'page', 'whatsapp')),
  button_label TEXT    NOT NULL DEFAULT '' CHECK (length(button_label) <= 30),
  link         TEXT    NOT NULL DEFAULT '' CHECK (length(link) <= 200 AND (link = '' OR (substr(link, 1, 1) = '/' AND substr(link, 2, 1) <> '/'))),
  is_active    INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  show_from    INTEGER,
  show_until   INTEGER,
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL,
  CHECK (show_from IS NULL OR show_until IS NULL OR show_until > show_from),
  CHECK ((button_kind = 'page') = (link <> ''))
) STRICT;

-- Every store page asks for the live offer: switched on, then the latest start.
CREATE INDEX idx_daily_offers_live ON daily_offers (is_active, show_from);
