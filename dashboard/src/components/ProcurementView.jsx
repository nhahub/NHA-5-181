import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Truck,
  ClipboardCheck,
  AlertTriangle,
  ShieldAlert,
  Lock,
  Check,
  X,
  PackageCheck,
  Scale,
  Building2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { storeDb, systemDb, supabase } from '../lib/supabase';
import {
  decidePurchaseOrder,
  submitSupplierDelivery,
  resolveSupplierDispute,
} from '../lib/n8nClient';
import {
  localDecidePurchaseOrder,
  localSubmitSupplierDelivery,
  localResolveSupplierDispute,
} from '../lib/simulatorEngine';

function fmtEgp(n) {
  if (n == null || Number.isNaN(Number(n))) return '0';
  return Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });
}

function PoStatusBadge({ status }) {
  const map = {
    draft: 'bg-signal-azure/10 text-signal-azure ring-signal-azure/30',
    sent: 'bg-signal-amber/10 text-signal-amber ring-signal-amber/30',
    received: 'bg-signal-mint/10 text-signal-mint ring-signal-mint/30',
    qty_mismatch: 'bg-signal-rose/10 text-signal-rose ring-signal-rose/30',
    disputed: 'bg-signal-rose/10 text-signal-rose ring-signal-rose/30',
    cancelled: 'bg-hull-700 text-hull-400 ring-hull-600',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
        map[status] ?? 'bg-hull-700 text-hull-400 ring-hull-600'
      }`}
    >
      {status}
    </span>
  );
}

function PaymentStatusBadge({ status }) {
  const map = {
    held_dispute: 'bg-signal-rose/10 text-signal-rose ring-signal-rose/30',
    paid: 'bg-signal-mint/10 text-signal-mint ring-signal-mint/30',
    refunded: 'bg-signal-mint/10 text-signal-mint ring-signal-mint/30',
    pending: 'bg-signal-amber/10 text-signal-amber ring-signal-amber/30',
    cancelled: 'bg-hull-700 text-hull-400 ring-hull-600',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ${
        map[status] ?? 'bg-hull-700 text-hull-400 ring-hull-600'
      }`}
    >
      {status}
    </span>
  );
}

const ACTOR_ICON = {
  rules: [ShieldCheck, 'text-signal-azure'],
  ai: [Sparkles, 'text-signal-violet'],
  human: [UserCheck, 'text-signal-amber'],
  tool: [Wrench, 'text-signal-mint'],
};

function Section({ title, right, children }) {
  return (
    <div className="rounded-lg border border-hull-700 bg-hull-900 shadow-panel">
      <div className="flex items-center justify-between border-b border-hull-700 px-4 py-2.5">
        <span className="text-sm font-medium text-hull-400">{title}</span>
        {right}
      </div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

export default function ProcurementView() {
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [supplierPayments, setSupplierPayments] = useState([]);
  const [stock, setStock] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busyId, setBusyId] = useState(null);

  // Modal states: { po } when open
  const [checkInModal, setCheckInModal] = useState(null);
  const [receivedQty, setReceivedQty] = useState('');
  const [deliveryNotes, setDeliveryNotes] = useState('');
  const [forceDisputed, setForceDisputed] = useState(false);

  const [disputeModal, setDisputeModal] = useState(null);
  const [resolutionType, setResolutionType] = useState('Missing Units Delivered');
  const [referenceNo, setReferenceNo] = useState('');

  const loadAll = useCallback(async () => {
    const [poRes, supRes, payRes, stockRes, ledgerRes] = await Promise.all([
      storeDb().from('purchase_orders').select('*').order('created_at', { ascending: false }),
      storeDb().from('suppliers').select('*').order('name'),
      storeDb().from('supplier_payments').select('*').order('created_at', { ascending: false }),
      storeDb().from('stock').select('*').order('product_id'),
      systemDb()
        .from('decision_ledger')
        .select('*')
        .is('exception_id', null)
        .order('created_at', { ascending: false })
        .limit(15),
    ]);

    const firstError = poRes.error || supRes.error || payRes.error || stockRes.error || ledgerRes.error;
    if (firstError) {
      setLoadError(firstError.message);
    } else {
      setLoadError(null);
    }

    setPurchaseOrders(poRes.data ?? []);
    setSuppliers(supRes.data ?? []);
    setSupplierPayments(payRes.data ?? []);
    setStock(stockRes.data ?? []);
    setAuditLogs(ledgerRes.data ?? []);
  }, []);

  useEffect(() => {
    loadAll();

    const channel = supabase
      .channel('procurement-console')
      .on('postgres_changes', { event: '*', schema: 'store', table: 'purchase_orders' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'store', table: 'supplier_payments' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'store', table: 'suppliers' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'system', table: 'decision_ledger' }, loadAll)
      .subscribe();

    return () => channel.unsubscribe();
  }, [loadAll]);

  const supplierMap = useMemo(() => {
    const out = {};
    for (const s of suppliers) {
      out[s.id ?? s.supplier_id] = s;
    }
    return out;
  }, [suppliers]);

  const stockMap = useMemo(() => {
    const out = {};
    for (const p of stock) {
      out[p.product_id] = p;
    }
    return out;
  }, [stock]);

  const kpis = useMemo(() => {
    const activePos = purchaseOrders.filter((po) => po.status === 'draft' || po.status === 'sent').length;
    const disputedPos = purchaseOrders.filter(
      (po) => po.status === 'qty_mismatch' || po.status === 'disputed'
    ).length;
    const heldAmount = supplierPayments
      .filter((p) => p.status === 'held_dispute')
      .reduce((sum, p) => sum + Number(p.amount ?? 0), 0);
    const shortagePrevented = purchaseOrders.reduce(
      (sum, po) => sum + Number(po.discrepancy_amount ?? 0),
      0
    );
    return { activePos, disputedPos, heldAmount, shortagePrevented };
  }, [purchaseOrders, supplierPayments]);

  async function handlePoDecision(po, decision) {
    setBusyId(po.id);
    setActionError(null);
    try {
      await decidePurchaseOrder(po.id, decision, () => localDecidePurchaseOrder({ po, decision }));
      await loadAll();
    } catch (e) {
      setActionError(e.message ?? String(e));
    } finally {
      setBusyId(null);
    }
  }

  function openCheckIn(po) {
    const ordered = po.ordered_qty ?? po.quantity ?? 0;
    setCheckInModal(po);
    setReceivedQty(String(ordered));
    setDeliveryNotes('');
    setForceDisputed(false);
    setActionError(null);
  }

  async function handleCheckInSubmit(e) {
    e.preventDefault();
    if (!checkInModal) return;
    const po = checkInModal;
    setBusyId(po.id);
    setActionError(null);
    try {
      const qtyNum = Number(receivedQty);
      if (Number.isNaN(qtyNum) || qtyNum < 0) {
        throw new Error('Received quantity must be 0 or greater.');
      }
      await submitSupplierDelivery(
        {
          purchase_order_id: po.id,
          product_id: po.product_id,
          supplier_id: po.supplier_id,
          ordered_qty: Number(po.ordered_qty ?? po.quantity ?? 0),
          received_qty: qtyNum,
          notes: deliveryNotes,
          force_disputed: forceDisputed,
        },
        () =>
          localSubmitSupplierDelivery({
            po,
            receivedQty: qtyNum,
            notes: deliveryNotes,
            forceDisputed,
          })
      );
      setCheckInModal(null);
      await loadAll();
    } catch (err) {
      setActionError(err.message ?? String(err));
    } finally {
      setBusyId(null);
    }
  }

  function openDispute(po) {
    setDisputeModal(po);
    setResolutionType('Missing Units Delivered');
    setReferenceNo('');
    setActionError(null);
  }

  async function handleDisputeSubmit(e) {
    e.preventDefault();
    if (!disputeModal) return;
    const po = disputeModal;
    setBusyId(po.id);
    setActionError(null);
    try {
      await resolveSupplierDispute(
        {
          purchase_order_id: po.id,
          product_id: po.product_id,
          supplier_id: po.supplier_id,
          resolution_type: resolutionType,
          reference_no: referenceNo.trim() || null,
          discrepancy_amount: Number(po.discrepancy_amount ?? 0),
        },
        () =>
          localResolveSupplierDispute({
            po,
            resolutionType,
            referenceNo: referenceNo.trim(),
          })
      );
      setDisputeModal(null);
      await loadAll();
    } catch (err) {
      setActionError(err.message ?? String(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-6 my-6 space-y-6">
      {loadError && (
        <div className="rounded-md border border-signal-rose/30 bg-signal-rose/10 p-3 text-sm text-signal-rose">
          Could not load procurement tables: {loadError}. Verify grants/RLS on{' '}
          <code>store.purchase_orders</code>, <code>store.suppliers</code>,{' '}
          <code>store.supplier_payments</code>, and <code>system.decision_ledger</code>.
        </div>
      )}

      {actionError && (
        <div className="rounded-md border border-signal-rose/30 bg-signal-rose/10 p-3 text-sm text-signal-rose">
          {actionError}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-hull-700 bg-hull-900 p-4 shadow-panel">
          <div className="flex items-center justify-between text-xs font-medium text-hull-400">
            <span>Active Purchase Orders</span>
            <Truck size={15} className="text-signal-azure" />
          </div>
          <div className="tabular-figures mt-2 font-mono text-2xl font-semibold text-hull-100">
            {kpis.activePos}
          </div>
          <div className="mt-1 text-[11px] text-hull-500">Draft &amp; sent to suppliers</div>
        </div>

        <div className="rounded-lg border border-hull-700 bg-hull-900 p-4 shadow-panel">
          <div className="flex items-center justify-between text-xs font-medium text-hull-400">
            <span>Disputed Orders</span>
            <AlertTriangle size={15} className="text-signal-rose" />
          </div>
          <div className="tabular-figures mt-2 font-mono text-2xl font-semibold text-signal-rose">
            {kpis.disputedPos}
          </div>
          <div className="mt-1 text-[11px] text-hull-500">Quantity mismatch or disputed</div>
        </div>

        <div className="rounded-lg border border-hull-700 bg-hull-900 p-4 shadow-panel">
          <div className="flex items-center justify-between text-xs font-medium text-hull-400">
            <span>Payouts Held in Dispute</span>
            <Lock size={15} className="text-signal-amber" />
          </div>
          <div className="tabular-figures mt-2 font-mono text-2xl font-semibold text-hull-100">
            {fmtEgp(kpis.heldAmount)} <span className="text-sm font-normal text-hull-500">EGP</span>
          </div>
          <div className="mt-1 text-[11px] text-hull-500">Blocked until shipment resolved</div>
        </div>

        <div className="rounded-lg border border-hull-700 bg-hull-900 p-4 shadow-panel">
          <div className="flex items-center justify-between text-xs font-medium text-hull-400">
            <span>Shortage Losses Prevented</span>
            <ShieldAlert size={15} className="text-signal-mint" />
          </div>
          <div className="tabular-figures mt-2 font-mono text-2xl font-semibold text-signal-mint">
            {fmtEgp(kpis.shortagePrevented)} <span className="text-sm font-normal text-hull-500">EGP</span>
          </div>
          <div className="mt-1 text-[11px] text-hull-500">Total discrepancy withheld</div>
        </div>
      </div>

      {/* Purchase Orders Table */}
      <Section
        title="Purchase orders (store.purchase_orders)"
        right={<span className="text-xs text-hull-500">{purchaseOrders.length} orders</span>}
      >
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-hull-500">
              <th className="px-4 py-2 font-medium">PO ID</th>
              <th className="px-4 py-2 font-medium">Product</th>
              <th className="px-4 py-2 font-medium">Supplier</th>
              <th className="px-4 py-2 font-medium">Ordered / Received</th>
              <th className="px-4 py-2 font-medium">Total (EGP)</th>
              <th className="px-4 py-2 font-medium">Discrepancy (EGP)</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {purchaseOrders.map((po) => {
              const supplier = supplierMap[po.supplier_id];
              const product = stockMap[po.product_id];
              const ordered = po.ordered_qty ?? po.quantity ?? 0;
              const received = po.received_qty ?? '—';
              const total = po.total_amount ?? po.amount ?? 0;
              const discrepancy = po.discrepancy_amount ?? 0;
              const busy = busyId === po.id;

              return (
                <tr key={po.id} className="border-t border-hull-800 hover:bg-hull-850/50">
                  <td className="px-4 py-3 font-mono text-xs text-hull-300">{po.id}</td>
                  <td className="px-4 py-3">
                    <div className="text-hull-200">{product?.name ?? po.product_id}</div>
                    <div className="font-mono text-[11px] text-hull-500">{po.product_id}</div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-hull-300">{supplier?.name ?? po.supplier_id}</div>
                    <div className="font-mono text-[11px] text-hull-500">{po.supplier_id}</div>
                  </td>
                  <td className="tabular-figures px-4 py-3 font-mono text-xs text-hull-300">
                    {ordered} / <span className="text-hull-400">{received}</span>
                  </td>
                  <td className="tabular-figures px-4 py-3 font-mono text-hull-300">
                    {fmtEgp(total)} EGP
                  </td>
                  <td className="tabular-figures px-4 py-3 font-mono text-xs">
                    {Number(discrepancy) > 0 ? (
                      <span className="text-signal-rose">{fmtEgp(discrepancy)} EGP</span>
                    ) : (
                      <span className="text-hull-500">0 EGP</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <PoStatusBadge status={po.status} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {po.status === 'draft' && (
                        <>
                          <button
                            disabled={busy}
                            onClick={() => handlePoDecision(po, 'approve')}
                            className="inline-flex items-center gap-1 rounded-md bg-signal-mint/10 px-2.5 py-1 text-xs font-medium text-signal-mint ring-1 ring-signal-mint/30 hover:bg-signal-mint/20 disabled:opacity-50"
                          >
                            <Check size={12} /> Approve PO
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => handlePoDecision(po, 'reject')}
                            className="inline-flex items-center gap-1 rounded-md bg-signal-rose/10 px-2.5 py-1 text-xs font-medium text-signal-rose ring-1 ring-signal-rose/30 hover:bg-signal-rose/20 disabled:opacity-50"
                          >
                            <X size={12} /> Reject PO
                          </button>
                        </>
                      )}

                      {po.status === 'sent' && (
                        <button
                          disabled={busy}
                          onClick={() => openCheckIn(po)}
                          className="inline-flex items-center gap-1 rounded-md bg-signal-azure/10 px-2.5 py-1 text-xs font-medium text-signal-azure ring-1 ring-signal-azure/30 hover:bg-signal-azure/20 disabled:opacity-50"
                        >
                          <PackageCheck size={12} /> Check In Shipment
                        </button>
                      )}

                      {(po.status === 'qty_mismatch' || po.status === 'disputed') && (
                        <button
                          disabled={busy}
                          onClick={() => openDispute(po)}
                          className="inline-flex items-center gap-1 rounded-md bg-signal-amber/10 px-2.5 py-1 text-xs font-medium text-signal-amber ring-1 ring-signal-amber/30 hover:bg-signal-amber/20 disabled:opacity-50"
                        >
                          <Scale size={12} /> Resolve Dispute
                        </button>
                      )}

                      {(po.status === 'received' || po.status === 'cancelled') && (
                        <span className="text-xs text-hull-600">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {purchaseOrders.length === 0 && (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-sm text-hull-500">
                  No purchase orders found in <code>store.purchase_orders</code>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </Section>

      {/* Supplier Payments Ledger & Suppliers Directory */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <Section
            title="Supplier payments ledger (store.supplier_payments)"
            right={<span className="text-xs text-hull-500">{supplierPayments.length} payouts</span>}
          >
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="text-xs text-hull-500">
                  <th className="px-4 py-2 font-medium">Payment ID</th>
                  <th className="px-4 py-2 font-medium">PO ID</th>
                  <th className="px-4 py-2 font-medium">Supplier</th>
                  <th className="px-4 py-2 font-medium">Amount</th>
                  <th className="px-4 py-2 font-medium">Type</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Reference</th>
                </tr>
              </thead>
              <tbody>
                {supplierPayments.map((p) => {
                  const pid = p.payment_id ?? p.id;
                  const supplier = supplierMap[p.supplier_id];
                  return (
                    <tr key={pid} className="border-t border-hull-800">
                      <td className="px-4 py-2.5 font-mono text-xs text-hull-400">{pid}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-hull-300">
                        {p.purchase_order_id ?? '—'}
                      </td>
                      <td className="px-4 py-2.5 text-hull-300">
                        {supplier?.name ?? p.supplier_id ?? '—'}
                      </td>
                      <td className="tabular-figures px-4 py-2.5 font-mono text-hull-300">
                        {fmtEgp(p.amount)} EGP
                      </td>
                      <td className="px-4 py-2.5 text-xs text-hull-400">
                        {p.payment_type ?? '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        <PaymentStatusBadge status={p.status} />
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-hull-500">
                        {p.reference_no ?? '—'}
                      </td>
                    </tr>
                  );
                })}
                {supplierPayments.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-sm text-hull-500">
                      No supplier payments recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Section>
        </div>

        <Section
          title="Suppliers directory (store.suppliers)"
          right={<Building2 size={14} className="text-hull-500" />}
        >
          <div className="divide-y divide-hull-800">
            {suppliers.map((s) => {
              const sid = s.id ?? s.supplier_id;
              return (
                <div key={sid} className="px-4 py-3 text-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-hull-200">{s.name ?? sid}</span>
                    <span className="font-mono text-xs text-hull-500">{sid}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-hull-500">
                    {(s.email || s.contact_email) && <span>{s.email ?? s.contact_email}</span>}
                    {(s.phone || s.contact_phone) && <span>{s.phone ?? s.contact_phone}</span>}
                    {s.lead_time_days != null && <span>Lead time: {s.lead_time_days}d</span>}
                  </div>
                </div>
              );
            })}
            {suppliers.length === 0 && (
              <div className="px-4 py-8 text-center text-sm text-hull-500">
                No suppliers found in <code>store.suppliers</code>.
              </div>
            )}
          </div>
        </Section>
      </div>

      {/* System & Procurement Audit Log */}
      <Section
        title="System & procurement audit log (system.decision_ledger where exception_id IS NULL)"
        right={<ClipboardCheck size={14} className="text-hull-500" />}
      >
        <div className="divide-y divide-hull-800">
          {auditLogs.map((row) => {
            const [Icon, color] = ACTOR_ICON[row.actor] ?? [ShieldCheck, 'text-hull-400'];
            return (
              <div key={row.id} className="flex items-start gap-3 px-4 py-3">
                <span
                  className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-hull-800 ${color}`}
                >
                  <Icon size={14} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {row.step && (
                      <span className="rounded bg-hull-800 px-1.5 py-0.5 font-mono text-[11px] text-signal-azure">
                        {row.step}
                      </span>
                    )}
                    <span className="rounded bg-hull-850 px-1.5 py-0.5 font-mono text-[11px] text-hull-400">
                      {row.actor}
                    </span>
                    <span className="text-sm font-medium text-hull-200">{row.summary}</span>
                  </div>
                  {row.reason && <div className="mt-0.5 text-xs text-hull-400">{row.reason}</div>}
                </div>
                <div className="shrink-0 font-mono text-[11px] text-hull-500">
                  {new Date(row.created_at).toLocaleString()}
                </div>
              </div>
            );
          })}
          {auditLogs.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-hull-500">
              No system-level audit entries yet.
            </div>
          )}
        </div>
      </Section>

      {/* Check In Shipment Modal */}
      {checkInModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
            <div className="flex items-center justify-between border-b border-hull-700 pb-3">
              <div>
                <div className="text-sm font-semibold text-hull-200">Check In Shipment</div>
                <div className="font-mono text-xs text-hull-500">
                  {checkInModal.id} · Ordered {checkInModal.ordered_qty ?? checkInModal.quantity ?? 0} units
                </div>
              </div>
              <button
                onClick={() => setCheckInModal(null)}
                className="rounded p-1 text-hull-500 hover:bg-hull-800 hover:text-hull-300"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCheckInSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-hull-400">Received Quantity</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={receivedQty}
                  onChange={(e) => setReceivedQty(e.target.value)}
                  className="mt-1 w-full rounded-md border border-hull-700 bg-hull-850 px-3 py-2 font-mono text-sm text-hull-200 focus:border-signal-azure focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-hull-400">Inspection Notes</label>
                <textarea
                  rows={2}
                  value={deliveryNotes}
                  onChange={(e) => setDeliveryNotes(e.target.value)}
                  placeholder="Optional warehouse check-in notes or damage report..."
                  className="mt-1 w-full rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-200 focus:border-signal-azure focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-hull-400">
                <input
                  type="checkbox"
                  checked={forceDisputed}
                  onChange={(e) => setForceDisputed(e.target.checked)}
                  className="rounded border-hull-600 bg-hull-850 accent-signal-rose"
                />
                Flag shipment as disputed (e.g., damaged goods)
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCheckInModal(null)}
                  className="rounded-md border border-hull-700 px-3 py-1.5 text-sm text-hull-400 hover:bg-hull-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === checkInModal.id}
                  className="rounded-md bg-signal-azure/15 px-3.5 py-1.5 text-sm font-medium text-signal-azure ring-1 ring-signal-azure/30 hover:bg-signal-azure/25 disabled:opacity-50"
                >
                  {busyId === checkInModal.id ? 'Submitting…' : 'Confirm Check-In'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Resolve Dispute Modal */}
      {disputeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-md rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
            <div className="flex items-center justify-between border-b border-hull-700 pb-3">
              <div>
                <div className="text-sm font-semibold text-hull-200">Resolve Supplier Dispute</div>
                <div className="font-mono text-xs text-hull-500">
                  {disputeModal.id} · Discrepancy {fmtEgp(disputeModal.discrepancy_amount ?? 0)} EGP
                </div>
              </div>
              <button
                onClick={() => setDisputeModal(null)}
                className="rounded p-1 text-hull-500 hover:bg-hull-800 hover:text-hull-300"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleDisputeSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-hull-400">Resolution Type</label>
                <select
                  value={resolutionType}
                  onChange={(e) => setResolutionType(e.target.value)}
                  className="mt-1 w-full rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-200 focus:border-signal-amber focus:outline-none"
                >
                  <option value="Missing Units Delivered">Missing Units Delivered</option>
                  <option value="Credit Refund / Discount Applied">Credit Refund / Discount Applied</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-hull-400">Reference Number</label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  placeholder="e.g. CN-2026-041 or POD-9821"
                  className="mt-1 w-full rounded-md border border-hull-700 bg-hull-850 px-3 py-2 font-mono text-sm text-hull-200 focus:border-signal-amber focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDisputeModal(null)}
                  className="rounded-md border border-hull-700 px-3 py-1.5 text-sm text-hull-400 hover:bg-hull-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busyId === disputeModal.id}
                  className="rounded-md bg-signal-amber/15 px-3.5 py-1.5 text-sm font-medium text-signal-amber ring-1 ring-signal-amber/30 hover:bg-signal-amber/25 disabled:opacity-50"
                >
                  {busyId === disputeModal.id ? 'Resolving…' : 'Settle Dispute'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
