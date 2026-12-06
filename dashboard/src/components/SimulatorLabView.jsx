import { useEffect, useState } from 'react';
import { Truck, Zap } from 'lucide-react';
import { storeDb } from '../lib/supabase';
import {
  placeOrder,
  deliverOrder,
  injectDropCardInStock,
  injectDropCardOutOfStock,
  injectForceOversell,
  injectDuplicateOrderPair,
  injectUnremittedCod,
  injectDeadLetterError,
} from '../lib/simulatorEngine';

const CHAOS_BUTTONS = [
  { key: '1A', label: 'Drop card payment (in-stock → auto-fix)', fn: injectDropCardInStock },
  { key: '1B', label: 'Drop card payment (out-of-stock → refund)', fn: injectDropCardOutOfStock },
  { key: '2', label: 'Force oversell (-1 stock)', fn: injectForceOversell },
  { key: '3', label: 'Inject duplicate order pair', fn: injectDuplicateOrderPair },
  { key: '4', label: 'Inject unremitted COD (>24h)', fn: injectUnremittedCod },
  { key: '5', label: 'Inject API dead-letter error', fn: injectDeadLetterError },
];

export default function SimulatorLabView() {
  const [customers, setCustomers] = useState([]);
  const [products, setProducts] = useState([]);
  const [codOrders, setCodOrders] = useState([]);
  const [form, setForm] = useState({ customerId: '', productId: '', quantity: 1, method: 'card' });
  const [busyKey, setBusyKey] = useState(null);
  const [message, setMessage] = useState(null);

  async function loadFormData() {
    const [c, p, o] = await Promise.all([
      storeDb().from('customers').select('*').order('id'),
      storeDb().from('stock').select('*').order('product_id'),
      storeDb().from('orders').select('*').eq('method', 'cod').neq('status', 'delivered').order('created_at', { ascending: false }),
    ]);
    setCustomers(c.data ?? []);
    setProducts(p.data ?? []);
    setCodOrders(o.data ?? []);
    if (c.data?.[0] && !form.customerId) setForm((f) => ({ ...f, customerId: c.data[0].id }));
    if (p.data?.[0] && !form.productId) setForm((f) => ({ ...f, productId: p.data[0].product_id }));
  }

  useEffect(() => {
    loadFormData();
  }, []);

  async function run(key, fn) {
    setBusyKey(key);
    setMessage(null);
    try {
      await fn();
      setMessage({ ok: true, text: 'Done. Check the Operations tab for the new exception.' });
      await loadFormData();
    } catch (e) {
      setMessage({ ok: false, text: e.message ?? String(e) });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleCheckout() {
    await run('checkout', () =>
      placeOrder({
        customerId: form.customerId,
        productId: form.productId,
        quantity: Number(form.quantity),
        method: form.method,
      })
    );
  }

  return (
    <div className="mx-6 my-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
      <div className="space-y-6">
        <div className="rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
          <div className="text-sm font-medium text-hull-400">Customer checkout</div>
          <div className="mt-3 space-y-3">
            <select
              value={form.customerId}
              onChange={(e) => setForm({ ...form, customerId: e.target.value })}
              className="w-full rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-300"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.id})
                </option>
              ))}
            </select>
            <select
              value={form.productId}
              onChange={(e) => setForm({ ...form, productId: e.target.value })}
              className="w-full rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-300"
            >
              {products.map((p) => (
                <option key={p.product_id} value={p.product_id}>
                  {p.name} ({p.qty} in stock)
                </option>
              ))}
            </select>
            <div className="flex gap-3">
              <input
                type="number"
                min={1}
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: e.target.value })}
                className="w-20 rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-300"
              />
              <div className="flex flex-1 overflow-hidden rounded-md border border-hull-700">
                {['card', 'cod'].map((m) => (
                  <button
                    key={m}
                    onClick={() => setForm({ ...form, method: m })}
                    className={`flex-1 py-2 text-sm font-medium ${
                      form.method === m ? 'bg-hull-800 text-hull-300' : 'text-hull-500'
                    }`}
                  >
                    {m === 'card' ? 'Card (Paymob)' : 'Cash on delivery'}
                  </button>
                ))}
              </div>
            </div>
            <button
              onClick={handleCheckout}
              disabled={busyKey === 'checkout'}
              className="w-full rounded-md bg-signal-mint/10 py-2 text-sm font-medium text-signal-mint ring-1 ring-signal-mint/30 hover:bg-signal-mint/20 disabled:opacity-50"
            >
              Place order
            </button>
          </div>
        </div>

        <div className="rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
          <div className="flex items-center gap-2 text-sm font-medium text-hull-400">
            <Truck size={14} /> Courier delivery (open COD orders)
          </div>
          <div className="mt-3 space-y-2">
            {codOrders.length === 0 && <div className="text-sm text-hull-500">No open COD orders.</div>}
            {codOrders.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm">
                <div>
                  <div className="font-mono text-xs text-hull-500">{o.id}</div>
                  <div className="text-hull-300">{o.product_id}</div>
                  <div className="font-mono text-xs text-hull-500">{Number(o.total_amount).toFixed(0)} EGP</div>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => run(o.id + '-cash', () => deliverOrder(o, { cashCollected: true }))}
                    className="rounded-md bg-signal-mint/10 px-2 py-1 text-xs font-medium text-signal-mint ring-1 ring-signal-mint/30"
                  >
                    Deliver + cash collected
                  </button>
                  <button
                    onClick={() => run(o.id + '-unremit', () => deliverOrder(o, { cashCollected: false, backdateHours: 26 }))}
                    className="rounded-md bg-signal-amber/10 px-2 py-1 text-xs font-medium text-signal-amber ring-1 ring-signal-amber/30"
                  >
                    Deliver + cash unremitted
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
        <div className="flex items-center gap-2 text-sm font-medium text-hull-400">
          <Zap size={14} /> Chaos fault injectors
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2">
          {CHAOS_BUTTONS.map((b) => (
            <button
              key={b.key}
              onClick={() => run(b.key, b.fn)}
              disabled={busyKey === b.key}
              className="flex items-center gap-2 rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-left text-sm text-hull-300 transition hover:border-signal-amber/30 hover:text-signal-amber disabled:opacity-50"
            >
              <span className="font-mono text-xs text-hull-500">{b.key}</span>
              {b.label}
            </button>
          ))}
        </div>
        {message && (
          <div className={`mt-3 text-xs ${message.ok ? 'text-signal-mint' : 'text-signal-rose'}`}>{message.text}</div>
        )}
      </div>
    </div>
  );
}
