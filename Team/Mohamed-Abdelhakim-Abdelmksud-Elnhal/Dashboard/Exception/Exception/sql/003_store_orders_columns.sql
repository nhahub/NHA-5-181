-- OPTIONAL — needed by View 3 (Store Monitor) and View 4 (Simulator Lab).
-- The seeded snapshot in database_tables_with_queries.md only shows
-- store.orders with: id, customer_id, product_id, quantity, total_amount,
-- payment_id, status, created_at — no "method" (card/cod) or "delivered_at".
-- dashboard.md's spec needs both, so this adds them if they're missing.
-- This is Abdullah's table — have him review before running.

ALTER TABLE store.orders ADD COLUMN IF NOT EXISTS method TEXT DEFAULT 'card';
ALTER TABLE store.orders ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;
