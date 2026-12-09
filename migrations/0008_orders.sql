-- Module 8: WhatsApp orders. A customer fills a short form, the order is saved here,
-- then they send it to the shop on WhatsApp. Prices are copied onto each line when the
-- order is placed, so later price changes never rewrite an old order.
-- Money is integer paise; timestamps are integer milliseconds UTC. Orders are never deleted.

CREATE TABLE orders (
  id             INTEGER PRIMARY KEY,
  -- Idempotency key: submitting the same order twice returns the first one.
  uid            TEXT    NOT NULL UNIQUE CHECK (length(uid) BETWEEN 8 AND 80),
  -- Unguessable code for the customer's own confirmation page.
  token          TEXT    NOT NULL UNIQUE CHECK (length(token) = 32),
  customer_name  TEXT    NOT NULL CHECK (length(customer_name) BETWEEN 1 AND 80),
  -- 10-digit Indian mobile number.
  customer_phone TEXT    NOT NULL CHECK (length(customer_phone) = 10 AND customer_phone NOT GLOB '*[^0-9]*'),
  note           TEXT    NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  status         TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'confirmed', 'ready', 'completed', 'cancelled')),
  cancel_reason  TEXT    NOT NULL DEFAULT '' CHECK (length(cancel_reason) <= 200),
  total_paise    INTEGER NOT NULL CHECK (total_paise >= 0),
  -- SHA-256 of the visitor's IP, only to limit how many orders one visitor can place.
  ip_hash        TEXT    NOT NULL DEFAULT '',
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_orders_status ON orders (status, created_at DESC);
CREATE INDEX idx_orders_created ON orders (created_at DESC);
CREATE INDEX idx_orders_phone ON orders (customer_phone);
CREATE INDEX idx_orders_ip ON orders (ip_hash, created_at);

CREATE TABLE order_items (
  id               INTEGER PRIMARY KEY,
  order_id         INTEGER NOT NULL REFERENCES orders (id),
  variant_id       INTEGER NOT NULL REFERENCES product_variants (id),
  product_id       INTEGER NOT NULL REFERENCES products (id),
  product_name     TEXT    NOT NULL,
  variant_label    TEXT    NOT NULL,
  colour_name      TEXT    NOT NULL DEFAULT '',
  qty              INTEGER NOT NULL CHECK (qty BETWEEN 1 AND 10),
  unit_price_paise INTEGER NOT NULL CHECK (unit_price_paise > 0),
  mrp_paise        INTEGER NOT NULL CHECK (mrp_paise > 0)
) STRICT;
CREATE INDEX idx_order_items_order ON order_items (order_id);
CREATE INDEX idx_order_items_variant ON order_items (variant_id);
