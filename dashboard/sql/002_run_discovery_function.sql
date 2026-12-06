-- OPTIONAL. Wraps discovery_queries.md's 3 queries so the dashboard's
-- "Run reconciliation" button can call them via supabase.rpc('run_discovery').
-- If you don't create this, the button still works for the n8n webhook path
-- (VITE_N8N_WEBHOOK_BASE_URL) and silently no-ops on the RPC call otherwise.
--
-- This is a schema change — have Abdullah apply/review it, it's his table.
-- It only ever INSERTs into system.exceptions, never touches store.* tables.

CREATE OR REPLACE FUNCTION system.run_discovery()
RETURNS void
LANGUAGE sql
AS $$
  WITH detected AS (
    SELECT
      p.tenant_id,
      'payment_without_order'::TEXT AS type,
      p.id AS ref_key,
      'high'::TEXT AS severity,
      p.amount,
      jsonb_build_object(
        'payment_id', p.id,
        'customer_id', p.customer_id,
        'product_id', p.metadata->>'product_id',
        'quantity', COALESCE((p.metadata->>'quantity')::INT, 1),
        'provider_ref', p.provider_ref,
        'payment_created_at', p.created_at
      ) AS payload
    FROM store.payments p
    LEFT JOIN store.orders o ON o.payment_id = p.id
    WHERE p.status = 'succeeded'
      AND o.id IS NULL
      AND p.created_at < now() - interval '10 minutes'
  )
  INSERT INTO system.exceptions (tenant_id, type, ref_key, severity, amount, payload)
  SELECT tenant_id, type, ref_key, severity, amount, payload FROM detected
  ON CONFLICT (tenant_id, type, ref_key) DO NOTHING;

  WITH detected AS (
    SELECT
      s.tenant_id,
      'oversell'::TEXT AS type,
      s.product_id AS ref_key,
      'high'::TEXT AS severity,
      COALESCE(latest_ord.total_amount, s.price * ABS(s.qty)) AS amount,
      jsonb_build_object(
        'product_id', s.product_id,
        'product_name', s.name,
        'current_qty', s.qty,
        'latest_order_id', latest_ord.id,
        'payment_id', latest_ord.payment_id,
        'customer_id', latest_ord.customer_id
      ) AS payload
    FROM store.stock s
    LEFT JOIN LATERAL (
      SELECT o.id, o.payment_id, o.customer_id, o.total_amount
      FROM store.orders o
      WHERE o.product_id = s.product_id AND o.status NOT IN ('cancelled')
      ORDER BY o.created_at DESC
      LIMIT 1
    ) latest_ord ON true
    WHERE s.qty < 0
  )
  INSERT INTO system.exceptions (tenant_id, type, ref_key, severity, amount, payload)
  SELECT tenant_id, type, ref_key, severity, amount, payload FROM detected
  ON CONFLICT (tenant_id, type, ref_key) DO NOTHING;

  WITH dup_groups AS (
    SELECT
      tenant_id, customer_id, product_id, quantity,
      COUNT(*) AS dup_count,
      array_agg(id ORDER BY created_at ASC) AS order_ids,
      array_agg(payment_id ORDER BY created_at ASC) AS payment_ids,
      MAX(total_amount) AS single_order_amount
    FROM store.orders
    WHERE created_at > now() - interval '1 day' AND status NOT IN ('cancelled')
    GROUP BY tenant_id, customer_id, product_id, quantity
    HAVING COUNT(*) > 1
  )
  INSERT INTO system.exceptions (tenant_id, type, ref_key, severity, amount, payload)
  SELECT
    tenant_id, 'duplicate_order'::TEXT, order_ids[array_upper(order_ids, 1)],
    'medium'::TEXT, single_order_amount,
    jsonb_build_object(
      'customer_id', customer_id, 'product_id', product_id, 'quantity', quantity,
      'duplicate_count', dup_count, 'all_order_ids', order_ids,
      'duplicate_order_id', order_ids[array_upper(order_ids, 1)],
      'duplicate_payment_id', payment_ids[array_upper(payment_ids, 1)]
    )
  FROM dup_groups
  ON CONFLICT (tenant_id, type, ref_key) DO NOTHING;
$$;
