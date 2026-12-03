-- OPTIONAL. The dashboard reads from this view if it exists; if it doesn't,
-- the UI falls back to computing the same 4 numbers in the browser from
-- system.exceptions (see src/App.jsx -> fallbackKpis).
--
-- ⚠ Two of these numbers are NOT yet decided by the team (per Mohamed's
-- brief, "auto_resolution_rate_pct" and any "hours_saved" style metric are
-- proposed-only and need Amr's sign-off before they go in front of the
-- committee). This view omits hours_saved entirely for that reason.
-- Have Abdullah review before running this against the real schema.

CREATE OR REPLACE VIEW system.dashboard_kpis AS
SELECT
  tenant_id,
  COUNT(*) AS total_discovered,
  COUNT(*) FILTER (WHERE status = 'resolved') AS total_resolved,
  COUNT(*) FILTER (WHERE status IN ('awaiting_approval', 'needs_human')) AS action_required,
  COALESCE(SUM(amount) FILTER (WHERE type = 'payment_without_order' AND status = 'resolved'), 0) AS revenue_recovered_egp,
  COALESCE(SUM(amount) FILTER (WHERE type IN ('oversell', 'duplicate_order') AND status = 'resolved'), 0) AS losses_prevented_egp,
  CASE
    WHEN COUNT(*) FILTER (WHERE status = 'resolved') = 0 THEN NULL
    ELSE ROUND(
      100.0 * COUNT(*) FILTER (WHERE status = 'resolved' AND decision IS DISTINCT FROM 'human')
      / COUNT(*) FILTER (WHERE status = 'resolved')
    )
  END AS auto_resolution_rate_pct
FROM system.exceptions
GROUP BY tenant_id;
