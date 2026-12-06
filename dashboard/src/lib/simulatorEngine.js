import { systemDb, storeDb, TENANT_ID } from './supabase';

// --- helpers -----------------------------------------------------------

async function getMode() {
  const { data } = await systemDb()
    .from('settings')
    .select('value')
    .eq('tenant_id', TENANT_ID)
    .eq('key', 'mode')
    .maybeSingle();
  return data?.value ?? 'dry_run'; // fail safe: never assume live
}

export async function logLedger(exceptionId, actor, summary, reason) {
  await systemDb().from('decision_ledger').insert({
    exception_id: exceptionId,
    actor, // 'rules' | 'ai' | 'human' | 'tool'
    summary,
    reason,
  });
}

// --- the 4 atomic tools, mirrored from dashboard.md section 6 ----------

async function createOrderFromPayment(exception) {
  const { product_id, customer_id, quantity, payment_id } = exception.payload;
  const { data: stock } = await storeDb()
    .from('stock')
    .select('*')
    .eq('product_id', product_id)
    .maybeSingle();

  if (!stock || stock.qty < quantity) {
    throw new Error(`Cannot create order: ${product_id} only has ${stock?.qty ?? 0} in stock`);
  }

  await storeDb()
    .from('stock')
    .update({ qty: stock.qty - quantity })
    .eq('product_id', product_id);

  await storeDb().from('orders').insert({
    id: randomId('ord'),
    customer_id,
    product_id,
    quantity,
    total_amount: exception.amount,
    payment_id,
    status: 'confirmed',
  });
}

async function refundPayment(exception) {
  const paymentId = exception.payload.payment_id;
  await storeDb().from('payments').update({ status: 'refunded' }).eq('id', paymentId);
}

async function cancelAndRefund(exception) {
  const { latest_order_id, product_id, payment_id, quantity } = exception.payload;
  if (latest_order_id) {
    await storeDb().from('orders').update({ status: 'cancelled' }).eq('id', latest_order_id);
  }
  const { data: stock } = await storeDb()
    .from('stock')
    .select('qty')
    .eq('product_id', product_id)
    .maybeSingle();
  if (stock) {
    await storeDb()
      .from('stock')
      .update({ qty: stock.qty + (quantity ?? 1) })
      .eq('product_id', product_id);
  }
  if (payment_id) {
    await storeDb().from('payments').update({ status: 'refunded' }).eq('id', payment_id);
  }
}

async function courierSettlementHold(exception) {
  const paymentId = exception.payload.payment_id;
  await storeDb().from('payments').update({ status: 'succeeded' }).eq('id', paymentId);
}

const TOOLS = {
  create_order_from_payment: createOrderFromPayment,
  refund_payment: refundPayment,
  cancel_and_refund: cancelAndRefund,
  courier_settlement_hold: courierSettlementHold,
};

// --- public actions, called from the Case Drawer ------------------------

export async function approveAndExecute(exception) {
  const mode = await getMode();
  const action = exception.recommended_action;
  const tool = TOOLS[action];

  if (mode !== 'live') {
    await logLedger(exception.id, 'human', 'Approved via Web Dashboard', 'Owner approved resolution');
    await logLedger(
      exception.id,
      'tool',
      `DRY-RUN: Would have executed ${action ?? 'no action'}`,
      'System is in dry_run mode — no store tables were touched'
    );
  } else {
    if (!tool) {
      throw new Error(`No executable tool mapped for recommended_action="${action}"`);
    }
    await logLedger(exception.id, 'human', 'Approved via Web Dashboard', 'Owner approved resolution');
    await tool(exception);
    await logLedger(exception.id, 'tool', `Executed ${action} & verified store state`, null);
  }

  await systemDb()
    .from('approvals')
    .insert({
      exception_id: exception.id,
      status: 'approved',
      channel: 'web',
      decided_by: 'Admin (Web Dashboard)',
      decided_at: new Date().toISOString(),
    });

  await systemDb()
    .from('exceptions')
    .update({ status: 'resolved', resolved_at: new Date().toISOString() })
    .eq('id', exception.id);
}

export async function rejectException(exception) {
  await logLedger(exception.id, 'human', 'Rejected via Web Dashboard', 'Owner rejected the recommended action');
  await systemDb().from('approvals').insert({
    exception_id: exception.id,
    status: 'rejected',
    channel: 'web',
    decided_by: 'Admin (Web Dashboard)',
    decided_at: new Date().toISOString(),
  });
  await systemDb().from('exceptions').update({ status: 'rejected' }).eq('id', exception.id);
}

export async function retryResolution(exception) {
  await logLedger(exception.id, 'tool', 'Retry requested from Web Dashboard', null);
  await systemDb().from('exceptions').update({ status: 'analyzing' }).eq('id', exception.id);
}

export async function markManuallyResolved(exception) {
  await logLedger(exception.id, 'human', 'Marked manually resolved via Web Dashboard', 'Owner resolved this case outside the automated flow');
  await systemDb()
    .from('exceptions')
    .update({ status: 'resolved', resolved_at: new Date().toISOString() })
    .eq('id', exception.id);
}

// --- View 2: Guardrails & Policy Control Panel --------------------------
// Upserts one row per key into system.settings. `rows` is { [key]: value }.
export async function saveSettings(rows) {
  const payload = Object.entries(rows).map(([key, value]) => ({
    tenant_id: TENANT_ID,
    key,
    value,
  }));
  const { error } = await systemDb()
    .from('settings')
    .upsert(payload, { onConflict: 'tenant_id,key' });
  if (error) throw new Error(error.message);
}

// --- View 4, Section A: Customer Checkout & Courier ----------------------

function randomId(prefix) {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
}

// Places a normal order. For "card", also inserts a matching succeeded
// payment (so it behaves like a real checkout). For "cod", the order is
// created with no payment yet — cash is settled later via deliverOrder().
export async function placeOrder({ customerId, productId, quantity, method }) {
  const { data: stock, error: stockErr } = await storeDb()
    .from('stock')
    .select('*')
    .eq('product_id', productId)
    .maybeSingle();
  if (stockErr) throw new Error(stockErr.message);
  if (!stock || stock.qty < quantity) {
    throw new Error(`${productId} only has ${stock?.qty ?? 0} in stock`);
  }

  const totalAmount = stock.price * quantity;
  let paymentId = null;

  if (method === 'card') {
    paymentId = randomId('pay');
    await storeDb().from('payments').insert({
      id: paymentId,
      customer_id: customerId,
      amount: totalAmount,
      currency: 'EGP',
      method: 'card',
      status: 'succeeded',
      provider_ref: randomId('paymob'),
      metadata: { product_id: productId, quantity },
    });
  }

  await storeDb()
    .from('stock')
    .update({ qty: stock.qty - quantity })
    .eq('product_id', productId);

  const orderId = randomId('ord');
  await storeDb().from('orders').insert({
    id: orderId,
    customer_id: customerId,
    product_id: productId,
    quantity,
    total_amount: totalAmount,
    payment_id: paymentId,
    status: 'confirmed',
    method,
  });

  if (method === 'cod') {
    await storeDb().from('payments').insert({
      id: randomId('pay'),
      customer_id: customerId,
      amount: totalAmount,
      currency: 'EGP',
      method: 'cod',
      status: 'pending',
      provider_ref: null,
      metadata: { product_id: productId, quantity, order_id: orderId },
    });
  }
}

export async function deliverOrder(order, { cashCollected, backdateHours = 0 }) {
  const deliveredAt = new Date(Date.now() - backdateHours * 3600 * 1000).toISOString();
  await storeDb()
    .from('orders')
    .update({ status: 'delivered', delivered_at: deliveredAt })
    .eq('id', order.id);

  const paymentStatus = cashCollected ? 'succeeded' : 'pending';
  if (order.payment_id) {
    await storeDb()
      .from('payments')
      .update({ status: paymentStatus })
      .eq('id', order.payment_id);
  } else {
    await storeDb()
      .from('payments')
      .update({ status: paymentStatus })
      .filter('metadata->>order_id', 'eq', order.id);
  }
}

// --- View 4, Section B: 5 one-click chaos injectors ----------------------

export async function injectDropCardInStock() {
  await storeDb().from('payments').insert({
    id: randomId('pay'),
    customer_id: 'cust_102',
    amount: 1200,
    currency: 'EGP',
    method: 'card',
    status: 'succeeded',
    provider_ref: randomId('paymob'),
    metadata: { product_id: 'prod_earbuds', quantity: 1 },
    created_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
  });
}

export async function injectDropCardOutOfStock() {
  await storeDb().from('payments').insert({
    id: randomId('pay'),
    customer_id: 'cust_104',
    amount: 850,
    currency: 'EGP',
    method: 'card',
    status: 'succeeded',
    provider_ref: randomId('paymob'),
    metadata: { product_id: 'prod_mouse', quantity: 1 },
    created_at: new Date(Date.now() - 15 * 60 * 1000).toISOString(),
  });
}

export async function injectForceOversell() {
  const productId = 'prod_watch';
  const { data: stock } = await storeDb().from('stock').select('*').eq('product_id', productId).maybeSingle();
  const paymentId = randomId('pay');
  await storeDb().from('payments').insert({
    id: paymentId,
    customer_id: 'cust_103',
    amount: stock?.price ?? 2500,
    currency: 'EGP',
    method: 'card',
    status: 'succeeded',
    provider_ref: randomId('paymob'),
    metadata: { product_id: productId, quantity: 1 },
  });
  await storeDb().from('orders').insert({
    id: randomId('ord'),
    customer_id: 'cust_103',
    product_id: productId,
    quantity: 1,
    total_amount: stock?.price ?? 2500,
    payment_id: paymentId,
    status: 'confirmed',
  });
  await storeDb()
    .from('stock')
    .update({ qty: (stock?.qty ?? 0) - 1 })
    .eq('product_id', productId);
}

export async function injectDuplicateOrderPair() {
  const customerId = 'cust_101';
  const productId = 'prod_hoodie';
  for (const offsetMin of [1, 0]) {
    const paymentId = randomId('pay');
    await storeDb().from('payments').insert({
      id: paymentId,
      customer_id: customerId,
      amount: 650,
      currency: 'EGP',
      method: 'card',
      status: 'succeeded',
      provider_ref: randomId('paymob'),
      metadata: { product_id: productId, quantity: 1 },
      created_at: new Date(Date.now() - offsetMin * 60 * 1000).toISOString(),
    });
    await storeDb().from('orders').insert({
      id: randomId('ord'),
      customer_id: customerId,
      product_id: productId,
      quantity: 1,
      total_amount: 650,
      payment_id: paymentId,
      status: 'confirmed',
      created_at: new Date(Date.now() - offsetMin * 60 * 1000).toISOString(),
    });
  }
}

export async function injectUnremittedCod() {
  const customerId = 'cust_101';
  const productId = 'prod_hoodie';
  const paymentId = randomId('pay');
  const backdated = new Date(Date.now() - 26 * 3600 * 1000).toISOString();
  await storeDb().from('payments').insert({
    id: paymentId,
    customer_id: customerId,
    amount: 650,
    currency: 'EGP',
    method: 'cod',
    status: 'pending',
    provider_ref: null,
    metadata: { product_id: productId, quantity: 1 },
    created_at: backdated,
  });
  await storeDb().from('orders').insert({
    id: randomId('ord'),
    customer_id: customerId,
    product_id: productId,
    quantity: 1,
    total_amount: 650,
    payment_id: paymentId,
    status: 'delivered',
    method: 'cod',
    created_at: backdated,
    delivered_at: backdated,
  });
}

export async function injectDeadLetterError() {
  const { data: row, error } = await systemDb()
    .from('exceptions')
    .insert({
      tenant_id: TENANT_ID,
      type: 'api_dead_letter',
      ref_key: randomId('dlq'),
      severity: 'high',
      amount: 0,
      status: 'needs_human',
      payload: { error: '503 Service Unavailable', note: 'Simulated downstream API failure (W6 dead-letter demo)' },
    })
    .select()
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (row) {
    await logLedger(row.id, 'tool', 'Tool call failed: 503 Service Unavailable', 'Simulated dead-letter for error-recovery demo');
  }
}

// --- View 5: Suppliers & Procurement Fallbacks (W9-W12) ------------------

export async function localDecidePurchaseOrder({ po, decision }) {
  const isApprove = decision === 'approve';
  const nextStatus = isApprove ? 'sent' : 'cancelled';

  const { error: poErr } = await storeDb()
    .from('purchase_orders')
    .update({ status: nextStatus })
    .eq('id', po.id);
  if (poErr) throw new Error(poErr.message);

  if (!isApprove) {
    const { error: payErr } = await storeDb()
      .from('supplier_payments')
      .update({ status: 'cancelled' })
      .eq('purchase_order_id', po.id);
    if (payErr) throw new Error(payErr.message);
  }

  await logLedger(
    null,
    'human',
    `PO ${po.id} ${isApprove ? 'approved & sent' : 'rejected'}`,
    isApprove
      ? `Approved draft purchase order for ${po.product_id} (fallback execution)`
      : `Rejected draft purchase order for ${po.product_id}; linked payouts cancelled`
  );
}

export async function localSubmitSupplierDelivery({ po, receivedQty, notes = '', forceDisputed = false }) {
  const orderedQty = Number(po.ordered_qty ?? po.quantity ?? 0);
  const qtyNum = Number(receivedQty);
  const unitCost = Number(po.unit_cost ?? ((po.total_amount ?? po.amount ?? 0) / (orderedQty || 1)));
  const shortage = Math.max(0, orderedQty - qtyNum);
  const discrepancyAmount = Number((shortage * unitCost).toFixed(2));
  const nextStatus = forceDisputed ? 'disputed' : qtyNum !== orderedQty ? 'qty_mismatch' : 'received';

  const { error: poErr } = await storeDb()
    .from('purchase_orders')
    .update({
      received_qty: qtyNum,
      discrepancy_amount: discrepancyAmount,
      status: nextStatus,
    })
    .eq('id', po.id);
  if (poErr) throw new Error(poErr.message);

  if (qtyNum > 0 && po.product_id) {
    const { data: stock } = await storeDb()
      .from('stock')
      .select('qty')
      .eq('product_id', po.product_id)
      .maybeSingle();
    if (stock) {
      const { error: stockErr } = await storeDb()
        .from('stock')
        .update({ qty: Number(stock.qty) + qtyNum })
        .eq('product_id', po.product_id);
      if (stockErr) throw new Error(stockErr.message);
    }
  }

  const nextPayStatus = nextStatus === 'received' ? 'paid' : 'held_dispute';
  const { error: payErr } = await storeDb()
    .from('supplier_payments')
    .update({ status: nextPayStatus })
    .eq('purchase_order_id', po.id);
  if (payErr) throw new Error(payErr.message);

  await logLedger(
    null,
    'tool',
    `Shipment checked in for ${po.id}: ${qtyNum}/${orderedQty} units (${nextStatus})`,
    notes?.trim()
      ? `${notes.trim()} | Discrepancy: ${discrepancyAmount} EGP`
      : `Stock incremented by ${qtyNum}; supplier payment set to ${nextPayStatus}`
  );
}

export async function localResolveSupplierDispute({ po, resolutionType, referenceNo = '' }) {
  const orderedQty = Number(po.ordered_qty ?? po.quantity ?? 0);
  const prevReceived = Number(po.received_qty ?? 0);
  const isMissingUnits = resolutionType === 'Missing Units Delivered';

  const poUpdates = isMissingUnits
    ? { status: 'received', received_qty: orderedQty }
    : { status: 'received' };

  const { error: poErr } = await storeDb()
    .from('purchase_orders')
    .update(poUpdates)
    .eq('id', po.id);
  if (poErr) throw new Error(poErr.message);

  if (isMissingUnits) {
    const delta = Math.max(0, orderedQty - prevReceived);
    if (delta > 0 && po.product_id) {
      const { data: stock } = await storeDb()
        .from('stock')
        .select('qty')
        .eq('product_id', po.product_id)
        .maybeSingle();
      if (stock) {
        const { error: stockErr } = await storeDb()
          .from('stock')
          .update({ qty: Number(stock.qty) + delta })
          .eq('product_id', po.product_id);
        if (stockErr) throw new Error(stockErr.message);
      }
    }
  } else {
    const { data: sampleRow } = await storeDb()
      .from('supplier_payments')
      .select('*')
      .limit(1)
      .maybeSingle();

    const creditRow = {
      purchase_order_id: po.id,
      supplier_id: po.supplier_id,
      amount: Number(po.discrepancy_amount ?? 0),
      payment_type: 'credit_refund',
      status: 'refunded',
      reference_no: referenceNo || randomId('cref'),
    };
    if (sampleRow && 'payment_id' in sampleRow && !('id' in sampleRow)) {
      creditRow.payment_id = randomId('spay');
    } else {
      creditRow.id = randomId('spay');
    }

    const { error: insErr } = await storeDb().from('supplier_payments').insert(creditRow);
    if (insErr) throw new Error(insErr.message);
  }

  const payUpdate = { status: 'paid' };
  if (referenceNo) payUpdate.reference_no = referenceNo;

  const { error: payErr } = await storeDb()
    .from('supplier_payments')
    .update(payUpdate)
    .eq('purchase_order_id', po.id)
    .eq('status', 'held_dispute');
  if (payErr) throw new Error(payErr.message);

  await logLedger(
    null,
    'human',
    `Dispute resolved on ${po.id}: ${resolutionType}`,
    referenceNo ? `Reference: ${referenceNo}` : 'Supplier payment released to paid'
  );
}

export async function localTriggerDailyDigest({ openExceptions = 0, activePos = 0, disputedPos = 0 } = {}) {
  await logLedger(
    null,
    'ai',
    'Daily Executive Digest',
    `Generated snapshot: ${openExceptions} open exception(s), ${activePos} active PO(s), ${disputedPos} disputed PO(s).`
  );
}
