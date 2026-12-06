import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ShoppingBag,
  ShoppingCart,
  UserPlus,
  Plus,
  Minus,
  Trash2,
  CreditCard,
  Banknote,
  Package,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { storeDb, supabase, TENANT_ID } from '../lib/supabase';
import { submitCheckout } from '../lib/n8nClient';
import { placeOrder } from '../lib/simulatorEngine';

const CART_STORAGE_KEY = 'exceptiondesk_storefront_cart_v1';

function readStoredCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function StockBadge({ qty }) {
  if (qty < 0) {
    return (
      <span className="pulse-dot rounded-full bg-signal-rose/10 px-2 py-0.5 text-[11px] font-medium text-signal-rose ring-1 ring-signal-rose/30">
        OVERSELL ({qty})
      </span>
    );
  }
  if (qty === 0) {
    return (
      <span className="rounded-full bg-signal-amber/10 px-2 py-0.5 text-[11px] font-medium text-signal-amber ring-1 ring-signal-amber/30">
        Out of stock
      </span>
    );
  }
  return (
    <span className="rounded-full bg-signal-mint/10 px-2 py-0.5 text-[11px] font-medium text-signal-mint ring-1 ring-signal-mint/30">
      {qty} in stock
    </span>
  );
}

export default function ClientStorefrontView() {
  const [customers, setCustomers] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [stock, setStock] = useState([]);
  const [orders, setOrders] = useState([]);
  const [cart, setCart] = useState(() => readStoredCart());
  const [method, setMethod] = useState('card');
  const [checkingOut, setCheckingOut] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [loadError, setLoadError] = useState(null);

  // Collapsible New Customer Account form
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', email: '', phone: '' });
  const [creatingCustomer, setCreatingCustomer] = useState(false);

  const loadData = useCallback(async () => {
    const [custRes, stockRes, ordRes] = await Promise.all([
      storeDb().from('customers').select('*').order('id'),
      storeDb().from('stock').select('*').order('product_id'),
      storeDb().from('orders').select('*').order('created_at', { ascending: false }),
    ]);

    const firstErr = custRes.error || stockRes.error || ordRes.error;
    setLoadError(firstErr ? firstErr.message : null);

    const custList = custRes.data ?? [];
    setCustomers(custList);
    setStock(stockRes.data ?? []);
    setOrders(ordRes.data ?? []);

    setSelectedCustomerId((prev) => {
      if (prev && custList.some((c) => c.id === prev)) return prev;
      return custList[0]?.id ?? '';
    });
  }, []);

  useEffect(() => {
    loadData();

    const channel = supabase
      .channel('client-storefront-live')
      .on('postgres_changes', { event: '*', schema: 'store', table: 'stock' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'store', table: 'orders' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'store', table: 'customers' }, loadData)
      .subscribe();

    return () => channel.unsubscribe();
  }, [loadData]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota issues
    }
  }, [cart]);

  const stockMap = useMemo(() => {
    const map = {};
    for (const item of stock) map[item.product_id] = item;
    return map;
  }, [stock]);

  const cartItems = useMemo(() => {
    return cart.map((item) => {
      const live = stockMap[item.product_id];
      return {
        ...item,
        name: live?.name ?? item.name ?? item.product_id,
        price: Number(live?.price ?? item.price ?? 0),
        availableQty: live?.qty ?? 0,
      };
    });
  }, [cart, stockMap]);

  const cartSubtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cartItems]
  );

  const customerOrders = useMemo(
    () => orders.filter((o) => o.customer_id === selectedCustomerId),
    [orders, selectedCustomerId]
  );

  function addToCart(product) {
    setFeedback(null);
    setCart((prev) => {
      const existing = prev.find((i) => i.product_id === product.product_id);
      if (existing) {
        if (existing.quantity >= product.qty) return prev;
        return prev.map((i) =>
          i.product_id === product.product_id ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          product_id: product.product_id,
          name: product.name,
          price: Number(product.price),
          quantity: 1,
        },
      ];
    });
  }

  function updateQty(productId, delta) {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.product_id !== productId) return item;
          const maxQty = stockMap[productId]?.qty ?? item.quantity;
          const nextQty = Math.min(maxQty, item.quantity + delta);
          return nextQty <= 0 ? null : { ...item, quantity: nextQty };
        })
        .filter(Boolean)
    );
  }

  function removeItem(productId) {
    setCart((prev) => prev.filter((i) => i.product_id !== productId));
  }

  async function handleCreateCustomer(e) {
    e.preventDefault();
    if (!newCustomer.name.trim()) return;
    setCreatingCustomer(true);
    setFeedback(null);
    try {
      const newId = `cust_${Date.now()}`;
      const row = {
        id: newId,
        name: newCustomer.name.trim(),
      };
      if (newCustomer.email.trim()) row.email = newCustomer.email.trim();
      if (newCustomer.phone.trim()) row.phone = newCustomer.phone.trim();

      const { error } = await storeDb().from('customers').insert(row);
      if (error) throw new Error(error.message);

      setNewCustomer({ name: '', email: '', phone: '' });
      setShowNewCustomer(false);
      await loadData();
      setSelectedCustomerId(newId);
      setFeedback({ ok: true, text: `Customer account ${newId} created and selected.` });
    } catch (err) {
      setFeedback({ ok: false, text: err.message ?? String(err) });
    } finally {
      setCreatingCustomer(false);
    }
  }

  async function handleCheckout() {
    if (!selectedCustomerId) {
      setFeedback({ ok: false, text: 'Please select or create a customer account first.' });
      return;
    }
    if (cartItems.length === 0) return;

    setCheckingOut(true);
    setFeedback(null);
    try {
      let fallbackCount = 0;
      let liveCount = 0;

      for (const item of cartItems) {
        const res = await submitCheckout(
          {
            tenant_id: TENANT_ID,
            customer_id: selectedCustomerId,
            product_id: item.product_id,
            quantity: item.quantity,
            method,
            total_amount: item.price * item.quantity,
            source: 'client_storefront',
          },
          () =>
            placeOrder({
              customerId: selectedCustomerId,
              productId: item.product_id,
              quantity: item.quantity,
              method,
            })
        );
        if (res.mode === 'live') liveCount += 1;
        else fallbackCount += 1;
      }

      setCart([]);
      await loadData();
      setFeedback({
        ok: true,
        text:
          liveCount > 0
            ? `Order placed via live n8n checkout (${liveCount} item line${liveCount > 1 ? 's' : ''}).`
            : `Order placed via safe local fallback (${fallbackCount} item line${fallbackCount > 1 ? 's' : ''}).`,
      });
    } catch (err) {
      setFeedback({ ok: false, text: err.message ?? String(err) });
    } finally {
      setCheckingOut(false);
    }
  }

  return (
    <div className="mx-6 my-6 space-y-6">
      {loadError && (
        <div className="rounded-md border border-signal-rose/30 bg-signal-rose/10 p-3 text-sm text-signal-rose">
          Could not load storefront data: {loadError}
        </div>
      )}

      {/* Customer Account Bar */}
      <div className="rounded-lg border border-hull-700 bg-hull-900 p-4 shadow-panel">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 text-sm font-medium text-hull-300">
              <ShoppingBag size={16} className="text-signal-mint" />
              Shopping as
            </div>
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="rounded-md border border-hull-700 bg-hull-850 px-3 py-1.5 text-sm text-hull-200 focus:border-signal-mint focus:outline-none"
            >
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.id})
                </option>
              ))}
              {customers.length === 0 && <option value="">No customers available</option>}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowNewCustomer((v) => !v)}
            className="flex items-center gap-1.5 rounded-md border border-hull-700 bg-hull-850 px-3 py-1.5 text-xs font-medium text-hull-300 transition hover:border-signal-azure/40 hover:text-signal-azure"
          >
            <UserPlus size={14} />
            New Customer Account
            {showNewCustomer ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {showNewCustomer && (
          <form
            onSubmit={handleCreateCustomer}
            className="mt-4 grid grid-cols-1 gap-3 border-t border-hull-800 pt-4 sm:grid-cols-4"
          >
            <input
              type="text"
              required
              placeholder="Full name *"
              value={newCustomer.name}
              onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })}
              className="rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-200 focus:border-signal-azure focus:outline-none"
            />
            <input
              type="email"
              placeholder="Email address"
              value={newCustomer.email}
              onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })}
              className="rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-200 focus:border-signal-azure focus:outline-none"
            />
            <input
              type="tel"
              placeholder="Phone number"
              value={newCustomer.phone}
              onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
              className="rounded-md border border-hull-700 bg-hull-850 px-3 py-2 text-sm text-hull-200 focus:border-signal-azure focus:outline-none"
            />
            <button
              type="submit"
              disabled={creatingCustomer}
              className="rounded-md bg-signal-azure/15 px-4 py-2 text-sm font-medium text-signal-azure ring-1 ring-signal-azure/30 hover:bg-signal-azure/25 disabled:opacity-50"
            >
              {creatingCustomer ? 'Creating…' : 'Create Account'}
            </button>
          </form>
        )}
      </div>

      {/* Main Storefront Grid: Catalog + Cart */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Product Catalog */}
        <div className="space-y-4 lg:col-span-2">
          <div className="rounded-lg border border-hull-700 bg-hull-900 shadow-panel">
            <div className="flex items-center justify-between border-b border-hull-700 px-4 py-2.5">
              <span className="flex items-center gap-2 text-sm font-medium text-hull-300">
                <Package size={15} className="text-signal-azure" />
                Product Catalog
              </span>
              <span className="text-xs text-hull-500">{stock.length} products live</span>
            </div>

            <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
              {stock.map((p) => {
                const inCart = cart.find((i) => i.product_id === p.product_id)?.quantity ?? 0;
                const unavailable = p.qty <= 0 || inCart >= p.qty;
                return (
                  <div
                    key={p.product_id}
                    className="flex flex-col justify-between rounded-lg border border-hull-700 bg-hull-850 p-4 transition hover:border-hull-600"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-semibold text-hull-200">{p.name}</div>
                          <div className="font-mono text-xs text-hull-500">{p.product_id}</div>
                        </div>
                        <StockBadge qty={p.qty} />
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-hull-700/70 pt-3">
                      <div className="tabular-figures font-mono text-lg font-semibold text-hull-100">
                        {Number(p.price).toLocaleString('en-US')}{' '}
                        <span className="text-xs font-normal text-hull-500">EGP</span>
                      </div>

                      <button
                        type="button"
                        disabled={unavailable}
                        onClick={() => addToCart(p)}
                        className="inline-flex items-center gap-1.5 rounded-md bg-signal-mint/10 px-3 py-1.5 text-xs font-medium text-signal-mint ring-1 ring-signal-mint/30 transition hover:bg-signal-mint/20 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <Plus size={13} />
                        {inCart > 0 ? `Add (${inCart} in cart)` : 'Add to Cart'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Customer's Live Orders */}
          <div className="rounded-lg border border-hull-700 bg-hull-900 shadow-panel">
            <div className="flex items-center justify-between border-b border-hull-700 px-4 py-2.5">
              <span className="flex items-center gap-2 text-sm font-medium text-hull-300">
                <CheckCircle2 size={15} className="text-signal-mint" />
                Orders for {selectedCustomerId || 'selected customer'}
              </span>
              <span className="text-xs text-hull-500">{customerOrders.length} orders</span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs text-hull-500">
                    <th className="px-4 py-2 font-medium">Order ID</th>
                    <th className="px-4 py-2 font-medium">Product</th>
                    <th className="px-4 py-2 font-medium">Qty</th>
                    <th className="px-4 py-2 font-medium">Total</th>
                    <th className="px-4 py-2 font-medium">Method</th>
                    <th className="px-4 py-2 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {customerOrders.map((o) => (
                    <tr key={o.id} className="border-t border-hull-800">
                      <td className="px-4 py-2.5 font-mono text-xs text-hull-400">{o.id}</td>
                      <td className="px-4 py-2.5 text-hull-200">
                        {stockMap[o.product_id]?.name ?? o.product_id}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-xs text-hull-300">{o.quantity}</td>
                      <td className="tabular-figures px-4 py-2.5 font-mono text-hull-200">
                        {Number(o.total_amount).toFixed(2)} EGP
                      </td>
                      <td className="px-4 py-2.5">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${
                            o.method === 'cod'
                              ? 'bg-signal-amber/10 text-signal-amber'
                              : 'bg-signal-azure/10 text-signal-azure'
                          }`}
                        >
                          {(o.method ?? 'card').toUpperCase()}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-hull-400">{o.status}</td>
                    </tr>
                  ))}
                  {customerOrders.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-center text-sm text-hull-500">
                        No orders placed yet for this customer.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Shopping Cart Panel */}
        <div className="h-fit rounded-lg border border-hull-700 bg-hull-900 p-5 shadow-panel">
          <div className="flex items-center justify-between border-b border-hull-700 pb-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-hull-200">
              <ShoppingCart size={16} className="text-signal-mint" />
              Shopping Cart
            </div>
            <span className="rounded-full bg-hull-800 px-2 py-0.5 font-mono text-xs text-hull-300">
              {cartItems.reduce((s, i) => s + i.quantity, 0)} items
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {cartItems.length === 0 && (
              <div className="py-8 text-center text-sm text-hull-500">
                Your cart is empty. Add products from the catalog.
              </div>
            )}

            {cartItems.map((item) => (
              <div
                key={item.product_id}
                className="flex items-center justify-between gap-3 rounded-md border border-hull-700 bg-hull-850 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-hull-200">{item.name}</div>
                  <div className="font-mono text-xs text-hull-500">
                    {item.price.toLocaleString('en-US')} EGP each
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateQty(item.product_id, -1)}
                    className="rounded border border-hull-700 bg-hull-900 p-1 text-hull-400 hover:text-hull-200"
                  >
                    <Minus size={12} />
                  </button>
                  <span className="w-6 text-center font-mono text-xs text-hull-200">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    disabled={item.quantity >= item.availableQty}
                    onClick={() => updateQty(item.product_id, 1)}
                    className="rounded border border-hull-700 bg-hull-900 p-1 text-hull-400 hover:text-hull-200 disabled:opacity-40"
                  >
                    <Plus size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.product_id)}
                    className="ml-1 rounded p-1 text-hull-500 hover:text-signal-rose"
                    title="Remove item"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-5 space-y-4 border-t border-hull-700 pt-4">
            <div>
              <div className="mb-2 text-xs font-medium text-hull-400">Payment Method</div>
              <div className="grid grid-cols-2 overflow-hidden rounded-md border border-hull-700">
                <button
                  type="button"
                  onClick={() => setMethod('card')}
                  className={`flex items-center justify-center gap-1.5 py-2 text-xs font-medium transition ${
                    method === 'card'
                      ? 'bg-hull-800 text-signal-azure'
                      : 'text-hull-500 hover:text-hull-300'
                  }`}
                >
                  <CreditCard size={13} />
                  Card / Paymob
                </button>
                <button
                  type="button"
                  onClick={() => setMethod('cod')}
                  className={`flex items-center justify-center gap-1.5 border-l border-hull-700 py-2 text-xs font-medium transition ${
                    method === 'cod'
                      ? 'bg-hull-800 text-signal-amber'
                      : 'text-hull-500 hover:text-hull-300'
                  }`}
                >
                  <Banknote size={13} />
                  Cash on Delivery
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-sm">
              <span className="text-hull-400">Order Subtotal</span>
              <span className="tabular-figures font-mono text-lg font-semibold text-hull-100">
                {cartSubtotal.toLocaleString('en-US')} EGP
              </span>
            </div>

            <button
              type="button"
              disabled={cartItems.length === 0 || checkingOut}
              onClick={handleCheckout}
              className="w-full rounded-md bg-signal-mint/15 py-2.5 text-sm font-medium text-signal-mint ring-1 ring-signal-mint/30 transition hover:bg-signal-mint/25 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {checkingOut ? 'Placing Order…' : 'Place Order'}
            </button>

            {feedback && (
              <div
                className={`rounded-md border p-2.5 text-xs ${
                  feedback.ok
                    ? 'border-signal-mint/30 bg-signal-mint/10 text-signal-mint'
                    : 'border-signal-rose/30 bg-signal-rose/10 text-signal-rose'
                }`}
              >
                {feedback.text}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
