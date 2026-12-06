import { useEffect, useState } from 'react';
import { supabase, storeDb } from '../lib/supabase';

function StockBadge({ qty }) {
  if (qty < 0) return <span className="pulse-dot rounded-full bg-signal-rose/10 px-2 py-0.5 text-xs font-medium text-signal-rose ring-1 ring-signal-rose/30">OVERSELL: {qty} qty</span>;
  if (qty === 0) return <span className="rounded-full bg-signal-amber/10 px-2 py-0.5 text-xs font-medium text-signal-amber ring-1 ring-signal-amber/30">OUT OF STOCK</span>;
  return <span className="rounded-full bg-signal-mint/10 px-2 py-0.5 text-xs font-medium text-signal-mint ring-1 ring-signal-mint/30">{qty} in stock</span>;
}

function Section({ title, children }) {
  return (
    <div className="rounded-lg border border-hull-700 bg-hull-900 shadow-panel">
      <div className="border-b border-hull-700 px-4 py-2 text-sm font-medium text-hull-400">{title}</div>
      <div className="overflow-x-auto">{children}</div>
    </div>
  );
}

export default function StoreMonitorView() {
  const [stock, setStock] = useState([]);
  const [orders, setOrders] = useState([]);
  const [payments, setPayments] = useState([]);

  async function loadAll() {
    const [s, o, p] = await Promise.all([
      storeDb().from('stock').select('*').order('product_id'),
      storeDb().from('orders').select('*').order('created_at', { ascending: false }),
      storeDb().from('payments').select('*').order('created_at', { ascending: false }),
    ]);
    setStock(s.data ?? []);
    setOrders(o.data ?? []);
    setPayments(p.data ?? []);
  }

  useEffect(() => {
    loadAll();
    const channel = supabase
      .channel('store-monitor')
      .on('postgres_changes', { event: '*', schema: 'store', table: 'stock' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'store', table: 'orders' }, loadAll)
      .on('postgres_changes', { event: '*', schema: 'store', table: 'payments' }, loadAll)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const orderedPaymentIds = new Set(orders.map((o) => o.payment_id).filter(Boolean));

  return (
    <div className="mx-6 my-6 space-y-6">
      <Section title="Product inventory (store.stock)">
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
          {stock.map((p) => (
            <div key={p.product_id} className="rounded-md border border-hull-700 bg-hull-850 p-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="text-sm font-medium text-hull-300">{p.name}</div>
                  <div className="font-mono text-xs text-hull-500">{p.product_id}</div>
                </div>
                <div className="text-sm text-hull-400">{p.price} EGP</div>
              </div>
              <div className="mt-2">
                <StockBadge qty={p.qty} />
              </div>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Orders (store.orders)">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-hull-500">
              <th className="px-4 py-2 font-medium">Order</th>
              <th className="px-4 py-2 font-medium">Customer</th>
              <th className="px-4 py-2 font-medium">Product</th>
              <th className="px-4 py-2 font-medium">Qty</th>
              <th className="px-4 py-2 font-medium">Total</th>
              <th className="px-4 py-2 font-medium">Method</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {orders.map((o) => (
              <tr key={o.id} className="border-t border-hull-800">
                <td className="px-4 py-2 font-mono text-xs text-hull-400">{o.id}</td>
                <td className="px-4 py-2 text-hull-300">{o.customer_id}</td>
                <td className="px-4 py-2 text-hull-300">{o.product_id}</td>
                <td className="px-4 py-2 text-hull-400">{o.quantity}</td>
                <td className="px-4 py-2 text-hull-300">{Number(o.total_amount).toFixed(2)} EGP</td>
                <td className="px-4 py-2">
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${o.method === 'cod' ? 'bg-signal-amber/10 text-signal-amber' : 'bg-signal-azure/10 text-signal-azure'}`}>
                    {(o.method ?? 'card').toUpperCase()}
                  </span>
                </td>
                <td className="px-4 py-2 text-hull-400">{o.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <Section title="Payments (store.payments)">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs text-hull-500">
              <th className="px-4 py-2 font-medium">Payment</th>
              <th className="px-4 py-2 font-medium">Customer</th>
              <th className="px-4 py-2 font-medium">Amount</th>
              <th className="px-4 py-2 font-medium">Method</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Has order?</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => {
              const orphan = !orderedPaymentIds.has(p.id);
              return (
                <tr key={p.id} className="border-t border-hull-800">
                  <td className="px-4 py-2 font-mono text-xs text-hull-400">{p.id}</td>
                  <td className="px-4 py-2 text-hull-300">{p.customer_id}</td>
                  <td className="px-4 py-2 text-hull-300">{Number(p.amount).toFixed(2)} EGP</td>
                  <td className="px-4 py-2 text-hull-400">{p.method}</td>
                  <td className="px-4 py-2 text-hull-400">{p.status}</td>
                  <td className="px-4 py-2">
                    {orphan ? (
                      <span className="rounded-full bg-signal-rose/10 px-2 py-0.5 text-[11px] font-medium text-signal-rose ring-1 ring-signal-rose/30">
                        orphan payment
                      </span>
                    ) : (
                      <span className="text-hull-500">yes</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>
    </div>
  );
}
