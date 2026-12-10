-- Module 10: a multi-brand shop (phones and home appliances) with pre-bookings.
--
-- 1. Neutral wording for the first four categories and four appliance categories.
--    Both are additive: the previous release only reads slug, name and blurb.
-- 2. Pre-bookings: a customer asks the shop to reserve an upcoming launch. Never deleted;
--    cancelled ones keep their reason. Timestamps are integer milliseconds UTC.

UPDATE categories SET blurb = 'Smartphones from leading brands'              WHERE slug = 'mobiles';
UPDATE categories SET blurb = 'Tablets for study, work and play'             WHERE slug = 'tablets';
UPDATE categories SET blurb = 'Smart TVs in every screen size'               WHERE slug = 'smart-tvs';
UPDATE categories SET blurb = 'Earbuds, speakers, smart bands and watches'   WHERE slug = 'audio-wearables';

INSERT OR IGNORE INTO categories (slug, name, blurb, position) VALUES
  ('refrigerators',      'Refrigerators',      'Single door, double door and side-by-side refrigerators', 5),
  ('washing-machines',   'Washing machines',   'Top load and front load washing machines',                6),
  ('air-conditioners',   'Air conditioners',   'Split and window air conditioners',                       7),
  ('kitchen-appliances', 'Kitchen appliances', 'Microwave ovens, mixers, induction cooktops and more',   8);

CREATE TABLE bookings (
  id             INTEGER PRIMARY KEY,
  -- Idempotency key: sending the same form twice returns the first booking.
  uid            TEXT    NOT NULL UNIQUE CHECK (length(uid) BETWEEN 8 AND 80),
  -- Unguessable code for the customer's own confirmation page.
  token          TEXT    NOT NULL UNIQUE CHECK (length(token) = 32),
  -- What the customer wants reserved, in their own words, e.g. "Samsung Galaxy S26".
  item           TEXT    NOT NULL CHECK (length(item) BETWEEN 1 AND 120),
  customer_name  TEXT    NOT NULL CHECK (length(customer_name) BETWEEN 1 AND 80),
  customer_phone TEXT    NOT NULL CHECK (length(customer_phone) = 10 AND customer_phone NOT GLOB '*[^0-9]*'),
  note           TEXT    NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  status         TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'completed', 'cancelled')),
  cancel_reason  TEXT    NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 200),
  -- SHA-256 of the visitor's IP, only to limit how many bookings one visitor can send.
  ip_hash        TEXT    NOT NULL DEFAULT '',
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_bookings_status ON bookings (status, created_at DESC);
CREATE INDEX idx_bookings_created ON bookings (created_at DESC);
CREATE INDEX idx_bookings_phone ON bookings (customer_phone);
CREATE INDEX idx_bookings_ip ON bookings (ip_hash, created_at);
