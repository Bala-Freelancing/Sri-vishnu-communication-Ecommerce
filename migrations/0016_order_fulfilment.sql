-- Module 26: the customer says whether they will collect the order or would like it delivered.
-- A request only: the shop confirms delivery (area, charge, time) when it calls back.
-- Added with a default, so the previous release (which never sets it) keeps working.
ALTER TABLE orders ADD COLUMN fulfilment TEXT NOT NULL DEFAULT 'pickup' CHECK (fulfilment IN ('pickup', 'delivery'));
