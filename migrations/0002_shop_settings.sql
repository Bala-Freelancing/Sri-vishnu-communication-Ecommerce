-- Module 1: the shop's public details, shown on every store page and used for
-- WhatsApp links, the contact page and search-engine data (LocalBusiness).
-- Exactly one row (id = 1), created here so the store works before the owner
-- fills anything in.

CREATE TABLE shop_settings (
  id              INTEGER PRIMARY KEY CHECK (id = 1),
  shop_name       TEXT    NOT NULL CHECK (length(shop_name) BETWEEN 1 AND 80),
  tagline         TEXT    NOT NULL DEFAULT '' CHECK (length(tagline) <= 120),
  -- 91 + 10-digit Indian mobile, or '' when not set yet. (Short patterns only:
  -- D1 rejects long GLOB/LIKE patterns.)
  whatsapp_number TEXT    NOT NULL DEFAULT '' CHECK (whatsapp_number = '' OR (
                    length(whatsapp_number) = 12 AND whatsapp_number NOT GLOB '*[^0-9]*'
                    AND substr(whatsapp_number, 1, 3) IN ('916', '917', '918', '919'))),
  phone           TEXT    NOT NULL DEFAULT '' CHECK (length(phone) <= 20),
  email           TEXT    NOT NULL DEFAULT '' CHECK (length(email) <= 120),
  address_line    TEXT    NOT NULL DEFAULT '' CHECK (length(address_line) <= 200),
  city            TEXT    NOT NULL DEFAULT 'Thuraiyur' CHECK (length(city) <= 60),
  district        TEXT    NOT NULL DEFAULT 'Tiruchirappalli' CHECK (length(district) <= 60),
  state           TEXT    NOT NULL DEFAULT 'Tamil Nadu' CHECK (length(state) <= 60),
  pincode         TEXT    NOT NULL DEFAULT '' CHECK (pincode = '' OR (length(pincode) = 6 AND pincode NOT GLOB '*[^0-9]*' AND pincode NOT GLOB '0*')),
  opening_hours   TEXT    NOT NULL DEFAULT '' CHECK (length(opening_hours) <= 120),
  map_url         TEXT    NOT NULL DEFAULT '' CHECK (map_url = '' OR map_url LIKE 'https://%'),
  latitude        REAL    CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude       REAL    CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  instagram_url   TEXT    NOT NULL DEFAULT '' CHECK (instagram_url = '' OR instagram_url LIKE 'https://%'),
  facebook_url    TEXT    NOT NULL DEFAULT '' CHECK (facebook_url = '' OR facebook_url LIKE 'https://%'),
  updated_at      INTEGER NOT NULL
) STRICT;

INSERT INTO shop_settings (id, shop_name, tagline, updated_at)
VALUES (1, 'Sri Vishnu Communications', 'Xiaomi phones, TVs and accessories in Thuraiyur', 0);
