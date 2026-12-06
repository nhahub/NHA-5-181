const PLACEHOLDER_MARKER = 'YOUR-N8N-PLACEHOLDER';
const DEFAULT_TIMEOUT_MS = 4000;

const listeners = new Set();

/**
 * Subscribe to webhook execution events for UI toast / status banners.
 * Returns an unsubscribe function.
 */
export function subscribeWebhookEvents(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitWebhookEvent(event) {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch {
      // Ignore UI listener errors so webhook calls never fail
    }
  }
}

export function isPlaceholderWebhookUrl(baseUrl = import.meta.env.VITE_N8N_WEBHOOK_BASE_URL) {
  if (!baseUrl || typeof baseUrl !== 'string') return true;
  const trimmed = baseUrl.trim();
  return trimmed.length === 0 || trimmed.includes(PLACEHOLDER_MARKER);
}

function buildEndpoint(baseUrl, path, query = {}) {
  const cleanBase = (baseUrl || 'https://YOUR-N8N-PLACEHOLDER.example.com/webhook').replace(/\/+$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${cleanBase}${cleanPath}`;
  const entries = Object.entries(query ?? {}).filter(([, v]) => v !== undefined && v !== null);
  if (entries.length === 0) return url;
  const params = new URLSearchParams(entries.map(([k, v]) => [k, String(v)]));
  return `${url}?${params.toString()}`;
}

async function runFallback(name, endpoint, payload, localFallbackFn) {
  if (typeof localFallbackFn === 'function') {
    await localFallbackFn();
  }
  const result = {
    ok: true,
    mode: 'fallback',
    name,
    endpoint,
    payload,
    message: 'Placeholder/offline webhook — executed safe local Supabase update',
    timestamp: new Date().toISOString(),
  };
  emitWebhookEvent(result);
  return result;
}

/**
 * Unified hybrid webhook caller.
 * Uses live n8n endpoint when configured and reachable; otherwise falls back
 * safely to localFallbackFn without throwing on placeholder/offline URLs.
 */
export async function callWebhook({
  name,
  path,
  method = 'POST',
  query = {},
  body = null,
  localFallbackFn = null,
}) {
  const baseUrl = import.meta.env.VITE_N8N_WEBHOOK_BASE_URL;
  const endpoint = buildEndpoint(baseUrl, path, query);
  const payload = body ?? query;

  if (isPlaceholderWebhookUrl(baseUrl)) {
    return runFallback(name, endpoint, payload, localFallbackFn);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);

  try {
    const headers = { 'Content-Type': 'application/json' };
    const adminKey = import.meta.env.VITE_N8N_ADMIN_KEY;
    if (typeof adminKey === 'string' && adminKey.trim().length > 0) {
      headers['x-admin-key'] = adminKey.trim();
    }

    const fetchOptions = {
      method,
      signal: controller.signal,
      headers,
    };
    if (body !== null && method !== 'GET' && method !== 'HEAD') {
      fetchOptions.body = JSON.stringify(body);
    }

    const res = await fetch(endpoint, fetchOptions);
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Webhook "${name}" returned HTTP ${res.status}${errText ? `: ${errText}` : ''}`);
    }

    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json')
      ? await res.json().catch(() => null)
      : await res.text().catch(() => null);

    const result = {
      ok: true,
      mode: 'live',
      name,
      endpoint,
      payload,
      data,
      message: `Live webhook sent (${res.status})`,
      timestamp: new Date().toISOString(),
    };
    emitWebhookEvent(result);
    return result;
  } catch (err) {
    const isNetworkOrTimeout =
      err?.name === 'AbortError' ||
      err instanceof TypeError ||
      /network|failed to fetch|load failed|timeout/i.test(err?.message ?? '');

    if (isNetworkOrTimeout) {
      return runFallback(name, endpoint, payload, localFallbackFn);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export function triggerDiscovery(payload = {}, localFallbackFn = null) {
  return callWebhook({
    name: 'discovery',
    path: import.meta.env.VITE_WEBHOOK_DISCOVERY || '/run-discovery',
    method: 'POST',
    body: payload,
    localFallbackFn,
  });
}

export function submitCheckout(payload = {}, localFallbackFn = null) {
  return callWebhook({
    name: 'checkout',
    path: import.meta.env.VITE_WEBHOOK_CHECKOUT || '/sim-checkout',
    method: 'POST',
    body: {
      ...payload,
      payment_method: payload.payment_method || payload.method || 'card',
    },
    localFallbackFn,
  });
}

export function sendApprovalDecision(payload = {}, localFallbackFn = null) {
  return callWebhook({
    name: 'approval-decision',
    path: import.meta.env.VITE_WEBHOOK_APPROVAL || '/approval-decision',
    method: 'POST',
    body: payload,
    localFallbackFn,
  });
}

export function decidePurchaseOrder(poIdOrPayload, decisionOrFallback = null, maybeFallback = null) {
  const isStringCall = typeof poIdOrPayload === 'string';
  const purchaseOrderId = isStringCall
    ? poIdOrPayload
    : (poIdOrPayload?.po_id ?? poIdOrPayload?.purchase_order_id);
  const decision = isStringCall
    ? decisionOrFallback
    : (poIdOrPayload?.action ?? poIdOrPayload?.decision);
  const localFallbackFn = isStringCall ? maybeFallback : decisionOrFallback;

  return callWebhook({
    name: 'po-decision',
    path: import.meta.env.VITE_WEBHOOK_PO_DECISION || '/po-decision',
    method: 'GET',
    query: { po_id: purchaseOrderId, action: decision },
    body: null,
    localFallbackFn,
  });
}

export function submitSupplierDelivery(payload = {}, localFallbackFn = null) {
  return callWebhook({
    name: 'supplier-delivery',
    path: import.meta.env.VITE_WEBHOOK_SUPPLIER_DELIVERY || '/supplier-delivery',
    method: 'POST',
    body: {
      ...payload,
      po_id: payload.po_id ?? payload.purchase_order_id,
    },
    localFallbackFn,
  });
}

export function resolveSupplierDispute(payload = {}, localFallbackFn = null) {
  return callWebhook({
    name: 'resolve-dispute',
    path: import.meta.env.VITE_WEBHOOK_RESOLVE_DISPUTE || '/resolve-dispute',
    method: 'POST',
    body: {
      ...payload,
      po_id: payload.po_id ?? payload.purchase_order_id,
    },
    localFallbackFn,
  });
}

export function triggerDailyDigest(payload = {}, localFallbackFn = null) {
  return callWebhook({
    name: 'daily-digest',
    path: import.meta.env.VITE_WEBHOOK_DAILY_DIGEST || '/daily-digest',
    method: 'POST',
    body: payload,
    localFallbackFn,
  });
}
