-- Module 7: the stock report filters on is_active and stock.
CREATE INDEX idx_variants_stock ON product_variants (is_active, stock);
