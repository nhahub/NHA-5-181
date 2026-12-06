# ExceptionDesk Dashboard — Current State, Database Wiring & n8n Integration Map

**Project:** `exceptiondesk-dashboard` (`v1.0.0`)  
**Inspected Workspace:** `c:\Users\pc\Desktop\DEPI GP\Dash\Exception`  
**Audience:** n8n Workflow Architect & Full-Stack Team (for aligning workflows **W1–W12** with the React UI)

---

## 1. Current Shape & Architecture of the Dashboard (How It Works Now)

### 1.1 Tech Stack & Directory Tree

* **Stack (`package.json`):** React `^18.3.1`, Vite `^5.3.1` (`@vitejs/plugin-react` `^4.3.1`), JavaScript (`.js`/`.jsx`, ES modules, no TypeScript), Tailwind CSS `^3.4.4` (custom `hull` and `signal` tokens, `IBM Plex Sans` & `IBM Plex Mono`), `lucide-react` `^0.383.0`, `recharts` `^2.12.7`, and `@supabase/supabase-js` `^2.45.4`.
* **State & Routing:** Local React hooks (`useState`, `useEffect`, `useCallback`, `useMemo`) + `localStorage` for the storefront cart + Supabase Realtime `postgres_changes`. No external state library or URL router (`react-router-dom`) is installed.

```text
Exception/
├── .env                                  # Active Supabase URL/anon key + placeholder n8n webhook URLs
├── .env.example                          # Template env file with redacted Supabase & placeholder n8n keys
├── .gitignore                            # Ignores node_modules, dist, .env, .env.local
├── DASHBOARD_ARCHITECTURE_REPORT.md      # Baseline pre-upgrade architecture report
├── index.html                            # Loads IBM Plex Sans/Mono fonts and /src/main.jsx
├── package.json                          # Dependencies & scripts (dev, build, preview)
├── postcss.config.js                     # Tailwind + Autoprefixer config
├── README.md                             # Team setup notes & SQL caveats
├── tailwind.config.js                    # Custom hull (950-300) & signal (mint/amber/rose/violet/azure) colors
├── vite.config.js                        # Vite React plugin + dev server port 5173 (no proxy yet)
├── sql/
│   ├── 001_dashboard_kpis_view.sql       # Optional system.dashboard_kpis SQL view
│   ├── 002_run_discovery_function.sql    # Optional system.run_discovery() SQL RPC function
│   └── 003_store_orders_columns.sql      # Optional ALTER TABLE adding method & delivered_at to store.orders
└── src/
    ├── main.jsx                          # ReactDOM.createRoot entrypoint
    ├── index.css                         # Dark radial background, .tabular-figures, .pulse-dot animation
    ├── App.jsx                           # Root shell, Role Switcher, Webhook Toast Banner, Admin tabs, Realtime listeners
    ├── lib/
    │   ├── supabase.js                   # Supabase client + systemDb() / storeDb() helpers + TENANT_ID = 'demo'
    │   ├── n8nClient.js                  # Hybrid webhook client (placeholder/timeout detection + localFallbackFn + toast events)
    │   └── simulatorEngine.js            # Local fallback logic for exceptions, checkout/courier, chaos injectors, & W9-W12 procurement
    └── components/
        ├── TopGuardrailBar.jsx           # Mode badge (Live/Dry-run), limits summary, Send Daily Digest & Run reconciliation buttons
        ├── KpiCards.jsx                  # Hero at-risk EGP card + Revenue recovered, Losses prevented, Auto-fix rate
        ├── ExceptionsInsights.jsx        # Recharts donut PieChart (by type) + horizontal BarChart (by status)
        ├── ExceptionsTable.jsx           # Filterable exceptions queue with severity dot, 4-step stepper, confidence bar
        ├── CaseDrawer.jsx                # Slide-over exception drawer: stock context, AI reasoning, RTL Telegram msg, approvals, decision ledger
        ├── GuardrailsView.jsx            # Dry-run/Live mode toggle, 4 threshold sliders, 4 exception feature switches
        ├── StoreMonitorView.jsx          # Live read-only monitor for store.stock, store.orders, and store.payments (orphan flag)
        ├── ProcurementView.jsx           # W9-W12 console: KPIs, Purchase Orders + modals, Supplier Payments, Suppliers, Audit Log
        ├── SimulatorLabView.jsx          # Simulator checkout form, COD courier delivery buttons, & 6 chaos injectors
        └── ClientStorefrontView.jsx      # Customer account bar, catalog, localStorage cart, checkout loop, & live customer orders
```

### 1.2 UI Layout, Role Switcher & Views

#### Role Switcher (`src/App.jsx`)
* **Control:** Segmented pill in the top-right `<header>` toggling between **Admin Console** (`role = 'admin'`) and **Client Storefront** (`role = 'client'`).
* **URL Sync:** `getInitialRole()` reads `?role=client` on initial page load (defaults to `'admin'`). Calling `switchRole(nextRole)` updates React state and mutates the URL query string via `window.history.replaceState({}, '', url.toString())` without reloading.
* **Shell Switching:** When `role === 'client'`, `App.jsx` hides `<TopGuardrailBar />` and the admin `TABS` bar and renders `<ClientStorefrontView />`. Both roles share the top `<header>`, the dismissible `webhookToast` banner, and `<footer>`.

#### Admin Console Tabs (`src/App.jsx`, `TABS`)
1. **`Operations` (`view === 'ops'`):**
   * **`KpiCards.jsx`:** Displays "Money waiting on a decision right now" (`atRisk` sum of `new`, `analyzing`, `awaiting_approval`, `needs_human`), open case count, `Revenue recovered`, `Losses prevented`, and provisional `Auto-fix rate` (from `system.dashboard_kpis` or `fallbackKpis()`).
   * **`ExceptionsInsights.jsx`:** Donut `PieChart` of exceptions by `type` and horizontal `BarChart` of exceptions by `status`.
   * **`ExceptionsTable.jsx`:** Filter tabs (`All`, `Needs approval`, `Needs human`, `Resolved`), 4-step `LifecycleStepper`, `ConfidenceBar`, formatted `EGP` amount, `StatusBadge`. Clicking a row sets `selectedId` and opens `CaseDrawer`.
   * **`CaseDrawer.jsx`:** Shows live `store.stock` context for `payload.product_id`, `payload.ai_reasoning`, RTL `payload.customer_message` (Telegram), action buttons (`Approve & execute`, `Reject`, `Retry resolution`, `Mark manually resolved`), and a vertical `system.decision_ledger` timeline.
2. **`Guardrails` (`view === 'guardrails'`, `GuardrailsView.jsx`):**
   * Execution mode toggle (`Dry-run` vs `Live`), 4 sliders (`refund_auto_limit`, `ai_min_confidence`, `payment_grace_minutes`, `cod_confirm_minutes`), 4 feature toggles (`payment_without_order`, `oversell`, `duplicate_order`, `cod_unremitted_cash`), and `Save guardrails` button.
3. **`Store monitor` (`view === 'store'`, `StoreMonitorView.jsx`):**
   * Read-only live view of `store.stock` cards (with `OVERSELL` / `OUT OF STOCK` / `in stock` badges), `store.orders` table, and `store.payments` table (highlighting payments with no matching `orders.payment_id` as `orphan payment`).
4. **`Procurement` (`view === 'procurement'`, `ProcurementView.jsx`):**
   * 4 KPI cards (`Active Purchase Orders`, `Disputed Orders`, `Payouts Held in Dispute`, `Shortage Losses Prevented`), Purchase Orders table with inline **Check In Shipment** and **Resolve Dispute** modals, Supplier Payments ledger, Suppliers directory, and latest 15 `system.decision_ledger` rows where `exception_id IS NULL`.
5. **`Simulator lab` (`view === 'lab'`, `SimulatorLabView.jsx`):**
   * Single-item checkout simulator (`card` / `cod`), open COD courier delivery simulator (`Deliver + cash collected` / `Deliver + cash unremitted`), and 6 chaos fault injectors (`1A`, `1B`, `2`, `3`, `4`, `5`).

#### Client Storefront (`src/components/ClientStorefrontView.jsx`)
1. **Customer Account Bar:** Dropdown populated from `store.customers` (`id`, `name`) plus a collapsible **New Customer Account** form (`name*`, `email`, `phone`) that inserts a customer with `id: cust_${Date.now()}`.
2. **Product Catalog:** Live grid from `store.stock` with stock badges and `Add to Cart` buttons (disabled when `qty <= 0` or cart qty reaches `qty`).
3. **Shopping Cart (`localStorage` key `exceptiondesk_storefront_cart_v1`):** Quantity `+` / `-`, item removal, payment method toggle (`Card / Paymob` vs `Cash on Delivery`), subtotal in `EGP`, and `Place Order`.
4. **Checkout Flow & Order History:** Loops through each cart item and invokes `submitCheckout()` (falling back to `placeOrder()`), clears the cart, reloads data, and displays live rows from `store.orders` filtered to `selectedCustomerId`.

### 1.3 Data Flow Summary

```text
React UI Action (Button / Modal / Form)
  ├──► n8nClient.js (callWebhook)
  │      ├── [Live URL reachable & 2xx] ──► POST http://<n8n-host>/webhook/<path> ──► n8n W1..W12 mutates Supabase
  │      └── [Placeholder OR timeout/network error] ──► localFallbackFn() in simulatorEngine.js mutates Supabase
  │      └── Emits event via subscribeWebhookEvents() ──► App.jsx renders dismissible webhookToast banner
  │
  └──► Supabase Realtime (postgres_changes on system.* & store.*) ──► React components re-fetch & re-render live
```

---

## 2. Current Supabase Database & Realtime Connections

### 2.1 Client Initialization (`src/lib/supabase.js`)

```js
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

// ExceptionDesk uses two custom schemas instead of "public" — never query
// without one of these two helpers.
export const systemDb = () => supabase.schema('system');
export const storeDb = () => supabase.schema('store');

export const TENANT_ID = 'demo';
```

### 2.2 Complete Database Operations Table

| File / Component | Schema & Table / View | Operation | Columns & Filters Used | Purpose |
| --- | --- | --- | --- | --- |
| `src/App.jsx` | `system.settings` | `SELECT` | `*`, `.eq('tenant_id', TENANT_ID)` | Load mode & guardrail limits into `settings` state |
| `src/App.jsx` | `system.exceptions` | `SELECT` | `*`, `.eq('tenant_id', TENANT_ID).order('created_at', { ascending: false })` | Load tenant exceptions for KPIs, charts, table, drawer |
| `src/App.jsx` | `system.dashboard_kpis` | `SELECT` | `*`, `.eq('tenant_id', TENANT_ID).maybeSingle()` | Fetch SQL KPI view (falls back to `fallbackKpis` on error) |
| `src/App.jsx` | `system.run_discovery` | `RPC` | `systemDb().rpc('run_discovery')` | Local fallback for `Run reconciliation` when webhook offline |
| `src/App.jsx` | `store.purchase_orders` | `SELECT` | `status` | Count `activePos` and `disputedPos` for `Send Daily Digest` payload |
| `src/App.jsx` | `system.exceptions`, `system.settings` | `REALTIME` | `supabase.channel('exceptiondesk-live-command-center')` (`event: '*'`) | Auto-refresh exceptions, KPIs, and settings |
| `src/components/CaseDrawer.jsx` | `store.stock` | `SELECT` | `*`, `.eq('product_id', productId).maybeSingle()` | Display live product name & `qty` inside drawer |
| `src/components/CaseDrawer.jsx` | `system.decision_ledger` | `SELECT` | `*`, `.eq('exception_id', exception.id).order('created_at', { ascending: true })` | Load chronological audit trail for selected exception |
| `src/components/CaseDrawer.jsx` | `system.decision_ledger` | `REALTIME` | `systemDb().channel('ledger-<id>')` (**BUG — see §2.3**) | Intended to live-refresh drawer ledger |
| `src/components/StoreMonitorView.jsx` | `store.stock` | `SELECT` | `*`, `.order('product_id')` | Render inventory grid with stock badges |
| `src/components/StoreMonitorView.jsx` | `store.orders` | `SELECT` | `*`, `.order('created_at', { ascending: false })` | Render orders table & detect ordered payment IDs |
| `src/components/StoreMonitorView.jsx` | `store.payments` | `SELECT` | `*`, `.order('created_at', { ascending: false })` | Render payments table & flag orphan payments |
| `src/components/StoreMonitorView.jsx` | `store.stock`, `store.orders`, `store.payments` | `REALTIME` | `supabase.channel('store-monitor')` (`event: '*'`) | Reload all 3 store monitor tables on any change |
| `src/components/ProcurementView.jsx` | `store.purchase_orders` | `SELECT` | `*`, `.order('created_at', { ascending: false })` | Populate PO table & KPIs |
| `src/components/ProcurementView.jsx` | `store.suppliers` | `SELECT` | `*`, `.order('name')` | Join supplier names & render Suppliers Directory |
| `src/components/ProcurementView.jsx` | `store.supplier_payments` | `SELECT` | `*`, `.order('created_at', { ascending: false })` | Populate Supplier Payments ledger & Held Payouts KPI |
| `src/components/ProcurementView.jsx` | `store.stock` | `SELECT` | `*`, `.order('product_id')` | Join product names onto PO rows |
| `src/components/ProcurementView.jsx` | `system.decision_ledger` | `SELECT` | `*`, `.is('exception_id', null).order('created_at', { ascending: false }).limit(15)` | Display latest 15 system/W9–W12 audit entries |
| `src/components/ProcurementView.jsx` | `store.purchase_orders`, `store.supplier_payments`, `store.suppliers`, `system.decision_ledger` | `REALTIME` | `supabase.channel('procurement-console')` (`event: '*'`) | Live-reload procurement tables & audit log |
| `src/components/ClientStorefrontView.jsx` | `store.customers` | `SELECT`, `INSERT` | `SELECT * ORDER BY id`; `INSERT { id: 'cust_<ts>', name, email?, phone? }` | Customer selector & New Customer Account creation |
| `src/components/ClientStorefrontView.jsx` | `store.stock` | `SELECT` | `*`, `.order('product_id')` | Product catalog & stock limits for cart |
| `src/components/ClientStorefrontView.jsx` | `store.orders` | `SELECT` | `*`, `.order('created_at', { ascending: false })` | Filtered client-side by `customer_id` for order history |
| `src/components/ClientStorefrontView.jsx` | `store.stock`, `store.orders`, `store.customers` | `REALTIME` | `supabase.channel('client-storefront-live')` (`event: '*'`) | Live-update catalog stock, orders, and customers |
| `src/components/SimulatorLabView.jsx` | `store.customers`, `store.stock`, `store.orders` | `SELECT` | `customers` by `id`; `stock` by `product_id`; `orders` `.eq('method', 'cod').neq('status', 'delivered')` | Populate Simulator Lab dropdowns & open COD list |
| `src/lib/simulatorEngine.js` (`getMode`, `saveSettings`) | `system.settings` | `SELECT`, `UPSERT` | `SELECT value` (`tenant_id, key='mode'`); `UPSERT { tenant_id, key, value }` onConflict `tenant_id,key` | Read live/dry_run mode & persist GuardrailsView |
| `src/lib/simulatorEngine.js` (`logLedger`, `localTriggerDailyDigest`) | `system.decision_ledger` | `INSERT` | `{ exception_id, actor, summary, reason }` | Append audit records (`exception_id` is `null` for W9–W12) |
| `src/lib/simulatorEngine.js` (Tools: `createOrderFromPayment`, `refundPayment`, `cancelAndRefund`, `courierSettlementHold`) | `store.stock`, `store.orders`, `store.payments` | `SELECT`, `INSERT`, `UPDATE` | Stock `qty`; Order `id: ord_<ts>_<rand>`, `status`; Payment `status: 'refunded' \| 'succeeded'` | Execute resolution tools in `live` mode only |
| `src/lib/simulatorEngine.js` (`approveAndExecute`, `rejectException`, `retryResolution`, `markManuallyResolved`) | `system.approvals`, `system.exceptions` | `INSERT`, `UPDATE` | `approvals`: `{ exception_id, status, channel: 'web', decided_by, decided_at }`; `exceptions`: `status`, `resolved_at` | Record human/tool case state transitions |
| `src/lib/simulatorEngine.js` (`placeOrder`, `deliverOrder`) | `store.stock`, `store.payments`, `store.orders` | `SELECT`, `INSERT`, `UPDATE` | Decrements `stock.qty`, inserts `pay_...` & `ord_...`, updates `delivered_at` & payment `status` | Checkout & COD delivery simulation / fallback |
| `src/lib/simulatorEngine.js` (Chaos `1A`–`5`) | `store.payments`, `store.orders`, `store.stock`, `system.exceptions` | `SELECT`, `INSERT`, `UPDATE` | Hardcoded IDs (`cust_101`–`cust_104`, `prod_earbuds`, `prod_mouse`, `prod_watch`, `prod_hoodie`, `dlq_...`) | Inject synthetic exceptions for demos |
| `src/lib/simulatorEngine.js` (Procurement fallbacks) | `store.purchase_orders`, `store.stock`, `store.supplier_payments` | `SELECT`, `INSERT`, `UPDATE` | PO `status`, `received_qty`, `discrepancy_amount`; stock `qty`; supplier payment `status`, `payment_type`, `reference_no` | Offline fallbacks for PO approval, shipment check-in, & dispute resolution |

### 2.3 Realtime Channel Audit & Remaining Null-Safety Risks

| File & Lines | Channel Creation | Cleanup Call | Status |
| --- | --- | --- | --- |
| `src/App.jsx:115-124` | `supabase.channel('exceptiondesk-live-command-center')` | `channel.unsubscribe()` | ✅ Uses root `supabase` client (recommend `supabase.removeChannel(channel)` for clean registry teardown) |
| `src/components/StoreMonitorView.jsx:37-46` | `supabase.channel('store-monitor')` | `supabase.removeChannel(channel)` | ✅ Fixed — uses root `supabase` client & `removeChannel` |
| `src/components/ProcurementView.jsx:144-152` | `supabase.channel('procurement-console')` | `channel.unsubscribe()` | ✅ Uses root `supabase` client (recommend `supabase.removeChannel(channel)`) |
| `src/components/ClientStorefrontView.jsx:94-101` | `supabase.channel('client-storefront-live')` | `channel.unsubscribe()` | ✅ Uses root `supabase` client (recommend `supabase.removeChannel(channel)`) |
| `src/components/CaseDrawer.jsx:65-74` | **`systemDb().channel(\`ledger-${exception.id}\`)`** | `channel.unsubscribe()` | ❌ **CRITICAL BUG:** `systemDb()` returns a `PostgrestClient` which has **no `.channel()` method**. Opening any exception in `CaseDrawer` throws `TypeError: systemDb().channel is not a function`. Must be changed to `supabase.channel(...)` + `supabase.removeChannel(channel)`. |

**Additional Null-Safety & Concurrency Risks:**
* **`CaseDrawer.jsx:112`:** `exception.status.replace(/_/g, ' ')` assumes `exception.status` is non-null.
* **`KpiCards.jsx:33` & `App.jsx:54,57`:** `Number(e.amount)` becomes `0` if `null`, or `NaN` if non-numeric.
* **`SimulatorLabView.jsx:41-42`:** Checks `!form.customerId` / `!form.productId` inside `loadFormData()` against an empty dependency closure; safe on initial mount only.
* **`SimulatorLabView.jsx`:** Does not subscribe to Supabase Realtime (stock counts in dropdown only update on mount or after a Simulator Lab action).
* **`simulatorEngine.js` (`deliverOrder`, line 246-249):** If `order.payment_id` is `null` (e.g., older COD orders), `.eq('id', order.payment_id)` sends `id=eq.null` which matches nothing instead of matching via `metadata->>order_id`! Notice `placeOrder()` for `cod` inserts `orders` with `payment_id: null` (line 219) and stores `order_id` inside `payments.metadata` (line 233) — so `deliverOrder()` cannot update the COD payment row via `order.payment_id`!

---

## 3. Local Device Setup, Webhook Links & Where to Put Them

### 3.1 Running Dashboard + Local n8n Together

* **Ports:**
  * React / Vite dashboard: `http://localhost:5173` (configured in `vite.config.js`)
  * Local n8n instance: `http://localhost:5678` (standard n8n port; webhook URLs are `http://localhost:5678/webhook/<path>` for active workflows or `/webhook-test/<path>` when testing in n8n UI).
* **Startup Commands:**
  ```bash
  # Terminal 1: Start local n8n (if running locally via npm/npx or Docker)
  n8n start

  # Terminal 2: Start ExceptionDesk Dashboard
  cd "c:\Users\pc\Desktop\DEPI GP\Dash\Exception"
  npm install
  npm run dev
  ```
* **CORS & Vite Proxy (`vite.config.js`):**
  * **Current state:** [`vite.config.js`](file:///c:/Users/pc/Desktop/DEPI%20GP/Dash/Exception/vite.config.js) currently has **no proxy**:
    ```js
    export default defineConfig({
      plugins: [react()],
      server: { port: 5173 }
    });
    ```
  * **CORS impact:** `src/lib/n8nClient.js` sends `headers: { 'Content-Type': 'application/json' }` on `POST` requests. From `http://localhost:5173` to `http://localhost:5678`, the browser sends a CORS preflight `OPTIONS` request. Unless n8n enables CORS (`N8N_CORS_ORIGIN=http://localhost:5173` or webhook node response headers), the browser blocks the request (and `n8nClient.js` treats the resulting `TypeError` as a network failure and runs `localFallbackFn`).
  * **Recommended Vite Proxy (zero-CORS local dev):** Add a proxy in `vite.config.js` and set `VITE_N8N_WEBHOOK_BASE_URL=/n8n/webhook` in `.env`:
    ```js
    export default defineConfig({
      plugins: [react()],
      server: {
        port: 5173,
        proxy: {
          '/n8n': {
            target: 'http://localhost:5678',
            changeOrigin: true,
            rewrite: (path) => path.replace(/^\/n8n/, ''),
          },
        },
      },
    });
    ```

### 3.2 Environment Variables (`.env` & `.env.example`)

| Variable | `.env` Value (Secrets Redacted) | `.env.example` Value | Default in `n8nClient.js` |
| --- | --- | --- | --- |
| `VITE_SUPABASE_URL` | `https://wahcuzaqkzcichsqkxtx.supabase.co` | `https://YOUR-PROJECT-REF.supabase.co` | None (required) |
| `VITE_SUPABASE_ANON_KEY` | `[REDACTED — sb_publishable_...]` | `YOUR-SUPABASE-ANON-KEY` | None (required) |
| `VITE_N8N_WEBHOOK_BASE_URL` | `https://YOUR-N8N-PLACEHOLDER.example.com/webhook` | `https://YOUR-N8N-PLACEHOLDER.example.com/webhook` | Treated as placeholder |
| `VITE_WEBHOOK_DISCOVERY` | `/run-discovery` | `/run-discovery` | `/run-discovery` |
| `VITE_WEBHOOK_CHECKOUT` | `/checkout` | `/checkout` | `/checkout` |
| `VITE_WEBHOOK_APPROVAL` | `/approval-decision` | `/approval-decision` | `/approval-decision` |
| `VITE_WEBHOOK_PO_DECISION` | `/po-decision` | `/po-decision` | `/po-decision` |
| `VITE_WEBHOOK_SUPPLIER_DELIVERY` | `/supplier-delivery` | `/supplier-delivery` | `/supplier-delivery` |
| `VITE_WEBHOOK_RESOLVE_DISPUTE` | `/resolve-dispute` | `/resolve-dispute` | `/resolve-dispute` |
| `VITE_WEBHOOK_DAILY_DIGEST` | `/daily-digest` | `/daily-digest` | `/daily-digest` |

### 3.3 How Hybrid Mode Works (`src/lib/n8nClient.js`)

1. **URL Assembly:** `buildEndpoint(baseUrl, path, query)` trims trailing `/` from `VITE_N8N_WEBHOOK_BASE_URL`, ensures `path` begins with `/`, and appends any `query` params.
2. **Placeholder Detection:** `isPlaceholderWebhookUrl(baseUrl)` returns `true` if `VITE_N8N_WEBHOOK_BASE_URL` is empty, missing, or contains `'YOUR-N8N-PLACEHOLDER'`. When `true`, `callWebhook()` skips `fetch()` entirely and immediately calls `runFallback()` → executes `await localFallbackFn()` → emits `{ mode: 'fallback', endpoint, payload, message }` to `subscribeWebhookEvents()` (rendering the amber banner in `App.jsx`).
3. **Live Request + 4000ms Timeout:** When a real URL (e.g., `http://localhost:5678/webhook` or `/n8n/webhook`) is configured, `callWebhook()` issues a `fetch()` with `AbortController` set to `4000ms` and `Content-Type: application/json`.
   * **2xx Response:** Parses JSON (or text fallback), emits `{ mode: 'live', endpoint, payload, data, message }` (mint banner in `App.jsx`), and returns it.
   * **Network Error / CORS Block / Timeout (`AbortError` / `TypeError`):** Catches the error and safely executes `runFallback()` (`localFallbackFn()`) instead of crashing the UI.
   * **HTTP 4xx / 5xx Response:** Throws `Error('Webhook "<name>" returned HTTP <status>: ...')` — **does NOT run `localFallbackFn()`** so intentional workflow rejections are not bypassed.
4. **How Teammates Switch to Live Local n8n:** Replace `VITE_N8N_WEBHOOK_BASE_URL` in `.env` with `http://localhost:5678/webhook` (or `/n8n/webhook` with the Vite proxy) and restart `npm run dev`. Individual paths can also be overridden via `VITE_WEBHOOK_*` in `.env`.

---

## 4. Complete Webhook & Button Integration Map (Wired vs. Missing)

### 4.1 Webhook & UI Actions Table

| UI View / Component | Button / Form Action | Current Wiring Status | Target Webhook Path & HTTP Method | Exact JSON Payload or Query Params Sent by Dashboard | What Local Fallback Currently Executes in Supabase | Missing n8n Workflow Details Needed |
| --- | --- | --- | --- | --- | --- | --- |
| `TopGuardrailBar.jsx` / `App.jsx` | **Run reconciliation** button | **Live/Placeholder Webhook + Fallback** (`triggerDiscovery`) | `POST ${BASE}/run-discovery` | `{ "tenant_id": "demo" }` | Calls `systemDb().rpc('run_discovery')` (swallows missing-RPC error), then re-fetches `system.exceptions` & `system.dashboard_kpis`. | Does **W1/W2/W3/W4/W5/W10** run behind `/run-discovery`, or only W1–W5? What response JSON does n8n return? Does n8n trigger AI triage synchronously or async? |
| `TopGuardrailBar.jsx` / `App.jsx` | **Send Daily Digest** button | **Live/Placeholder Webhook + Fallback** (`triggerDailyDigest`) | `POST ${BASE}/daily-digest` | `{ "tenant_id": "demo", "open_exceptions": <int>, "active_purchase_orders": <int>, "disputed_purchase_orders": <int> }` | Inserts `'Daily Executive Digest'` row (`actor: 'ai'`, `exception_id: null`) into `system.decision_ledger`. | **W9:** Should n8n query Supabase directly instead of relying on counts? Does W9 send email/Telegram/Slack? Expected response schema? |
| `CaseDrawer.jsx` | **Approve & execute** button (`status === 'awaiting_approval'`) | **Live/Placeholder Webhook + Fallback** (`sendApprovalDecision`) | `POST ${BASE}/approval-decision` | `{ "tenant_id": "demo", "exception_id": <id>, "type": <type>, "ref_key": <ref_key>, "decision": "approved", "recommended_action": <action>, "amount": <num>, "decided_by": "Admin (Web Dashboard)" }` | `approveAndExecute`: checks `system.settings.mode`; in `live` executes tool (`create_order_from_payment`, `refund_payment`, `cancel_and_refund`, `courier_settlement_hold`) on `store.*`; logs to `system.decision_ledger`, inserts `system.approvals`, sets `exceptions.status = 'resolved'`. | **W7/W8:** Exact webhook path/method expected by n8n; whether n8n reads `system.settings.mode` (`dry_run`/`live`); whether n8n writes `system.approvals` + `system.decision_ledger` + `exceptions.status` and sends customer Telegram message. |
| `CaseDrawer.jsx` | **Reject** button (`status === 'awaiting_approval'`) | **Live/Placeholder Webhook + Fallback** (`sendApprovalDecision`) | `POST ${BASE}/approval-decision` | Same as above with `"decision": "rejected"` | `rejectException`: logs `human` rejection to `system.decision_ledger`, inserts `system.approvals` (`rejected`), sets `exceptions.status = 'rejected'`. | **W7/W8:** Confirm `decision: "rejected"` handling, ledger message format, and any Telegram/email notification. |
| `CaseDrawer.jsx` | **Retry resolution** button (`needs_human` \| `failed`) | **Direct DB Only** (`retryResolution`) | *None wired* (Candidate: `/retry-exception`) | N/A | Logs `tool` entry to `system.decision_ledger`; updates `system.exceptions.status = 'analyzing'`. | **W6 / AI Re-triage:** Does setting `status = 'analyzing'` trigger a Supabase DB webhook in n8n, or must the dashboard POST to an n8n retry webhook? |
| `CaseDrawer.jsx` | **Mark manually resolved** button (`needs_human` \| `failed`) | **Direct DB Only** (`markManuallyResolved`) | *None wired* (Optional audit webhook) | N/A | Logs `human` entry to `system.decision_ledger`; updates `system.exceptions` (`status: 'resolved', resolved_at`). | Confirm whether manual closure should notify n8n or stay direct-to-DB. |
| `GuardrailsView.jsx` | **Save guardrails** button | **Direct DB Only** (`saveSettings`) | *None wired* | N/A | Upserts 6 keys (`mode`, `refund_auto_limit`, `ai_min_confidence`, `payment_grace_minutes`, `cod_confirm_minutes`, `features`) into `system.settings` on `(tenant_id, key)`. | Confirm all workflows read `system.settings` fresh per run (no n8n cache needing invalidation webhook). |
| `ClientStorefrontView.jsx` | **New Customer Account** form submit | **Direct DB Only** | *None wired* | N/A | Inserts `{ id: "cust_<ts>", name, email?, phone? }` into `store.customers`. | Confirm exact `store.customers` columns & whether welcome/CRM workflow exists. |
| `ClientStorefrontView.jsx` | **Place Order** button (loops per cart item) | **Live/Placeholder Webhook + Fallback** (`submitCheckout`) | `POST ${BASE}/checkout` | `{ "tenant_id": "demo", "customer_id": <id>, "product_id": <id>, "quantity": <int>, "method": "card" \| "cod", "total_amount": <num>, "source": "client_storefront" }` | `placeOrder`: verifies stock, inserts `payments` (`succeeded` for `card`, `pending` for `cod`), decrements `stock.qty`, inserts `orders` (`confirmed`). | **Checkout Workflow:** Should checkout accept a multi-item `items[]` array or single item per call? Should n8n simulate Paymob/dropped-order faults or always create clean orders? Expected response JSON (`order_id`, `payment_id`)? |
| `ProcurementView.jsx` | **Approve PO** / **Reject PO** (`status === 'draft'`) | **Live/Placeholder Webhook + Fallback** (`decidePurchaseOrder`) | `POST ${BASE}/po-decision` | `{ "purchase_order_id": <po.id>, "decision": "approve" \| "reject" }` | `localDecidePurchaseOrder`: updates `purchase_orders.status` (`sent` or `cancelled`); on reject cancels linked `supplier_payments`; logs to `system.decision_ledger` (`exception_id: null`). | **W10:** Does W10 expect `po_id` or `purchase_order_id`? Should payload include `supplier_id`, `product_id`, `decided_by`? Does n8n email the supplier on `'approve'`? |
| `ProcurementView.jsx` | **Check In Shipment** modal (`status === 'sent'`) | **Live/Placeholder Webhook + Fallback** (`submitSupplierDelivery`) | `POST ${BASE}/supplier-delivery` | `{ "purchase_order_id": <po.id>, "product_id": <id>, "supplier_id": <id>, "ordered_qty": <num>, "received_qty": <num>, "notes": <str>, "force_disputed": <bool> }` | `localSubmitSupplierDelivery`: updates `purchase_orders` (`received_qty`, `discrepancy_amount`, `status: 'received' \| 'qty_mismatch' \| 'disputed'`); increments `stock.qty`; sets `supplier_payments.status` (`paid` or `held_dispute`); logs to `decision_ledger`. | **W11:** Exact discrepancy/tolerance rules, whether n8n expects `po_id` vs `purchase_order_id`, whether n8n triggers supplier dispute email/Telegram alert when `qty_mismatch`/`disputed`, and exact `supplier_payments` creation vs update flow. |
| `ProcurementView.jsx` | **Resolve Dispute** modal (`qty_mismatch` \| `disputed`) | **Live/Placeholder Webhook + Fallback** (`resolveSupplierDispute`) | `POST ${BASE}/resolve-dispute` | `{ "purchase_order_id": <po.id>, "product_id": <id>, "supplier_id": <id>, "resolution_type": "Missing Units Delivered" \| "Credit Refund / Discount Applied", "reference_no": <str \| null>, "discrepancy_amount": <num> }` | `localResolveSupplierDispute`: sets `purchase_orders.status = 'received'`, restores missing stock OR inserts `'credit_refund'` row in `supplier_payments`, releases `held_dispute` payouts to `'paid'`, logs to `decision_ledger`. | **W12:** Exact enum strings expected for `resolution_type` (snake_case vs display string), how credit refunds/discounts adjust `supplier_payments.amount`, and email/audit format. |
| `SimulatorLabView.jsx` | **Place order** button | **Direct DB Only** (`placeOrder`) | *None wired* | N/A | Calls `placeOrder()` directly on `store.*` tables. | Decide whether Simulator Lab checkout stays Direct DB (as a pure simulator) or also routes through `/checkout`. |
| `SimulatorLabView.jsx` | **Deliver + cash collected** / **Deliver + cash unremitted** | **Direct DB Only** (`deliverOrder`) | *None wired* | N/A | Updates `orders.status = 'delivered'`, `delivered_at`, and `payments.status` (`succeeded`/`pending`). | Note: **COD payment bug** in `deliverOrder` (see §2.3 & §5.2). Confirm if W4/W5 triggers via cron/polling or needs a webhook. |
| `SimulatorLabView.jsx` | **Chaos buttons (`1A`, `1B`, `2`, `3`, `4`, `5`)** | **Direct DB Only** (`inject*`) | *None wired* | N/A | Inserts synthetic fault records into `store.*` or `system.exceptions` + `decision_ledger`. | Intentionally Direct DB to simulate upstream faults before W1–W6 detect them. |
| *Missing UI* | **Trigger Low-Stock / Auto-PO Scan (W10)** or **Create Manual PO** | **Missing UI/Trigger** | *None* (e.g. `POST ${BASE}/run-procurement-scan` or `/create-po`) | N/A | N/A | **W10:** Is W10 cron-scheduled in n8n, triggered on checkout, or does Procurement tab need a `"Scan Low Stock / Generate Draft POs"` button? |

### 4.2 Questions & Contracts Needed from the n8n Architect (W1–W12)

1. **Webhook Response Contract:** What JSON fields do W1–W12 return to the dashboard on `200 OK` (e.g., `{ ok, message, exception_id, order_id, po_id }`)? Currently `n8nClient.js` captures `data` but no UI component inspects `res.data` yet.
2. **Workflows W1–W6 (Discovery, Triage & Dead-Letter):**
   * Does `/run-discovery` execute all detection queries (W1 orphan card payments, W2 oversells, W3 duplicate orders, W4/W5 COD unremitted cash) and immediately run AI triage?
   * How is W6 (`Retry resolution` from `CaseDrawer`) triggered — via DB polling on `status = 'analyzing'`, Supabase DB webhook, or an explicit `/retry-exception` HTTP webhook?
3. **Workflows W7–W8 (Governance, Approvals & Execution):**
   * Does `/approval-decision` expect `decision: "approved" | "rejected"` or `"approve" | "reject"`?
   * Does n8n respect `system.settings.mode` (`dry_run` vs `live`) and write `system.approvals`, `system.decision_ledger`, and `system.exceptions.status` itself?
   * Does n8n send the Arabic `customer_message` via Telegram after approval/execution?
4. **Workflow W9 (Daily Executive Digest):**
   * Does `/daily-digest` expect any payload parameters beyond `tenant_id`, or does n8n aggregate Supabase metrics independently and insert into `system.decision_ledger` (`exception_id: null`) + send email/Telegram?
5. **Workflows W10–W12 (Suppliers & Procurement):**
   * **W10:** What triggers draft PO creation (cron, stock threshold webhook, or manual button)? Does `/po-decision` expect `purchase_order_id` or `po_id`, and `"approve" | "reject"`? What email/notification does W10 send to the supplier?
   * **W11:** Does `/supplier-delivery` compute `discrepancy_amount` and `qty_mismatch` threshold server-side in n8n? Does `po_decision` or `supplier_delivery` create the initial `store.supplier_payments` row?
   * **W12:** Does `/resolve-dispute` expect `"Missing Units Delivered"` / `"Credit Refund / Discount Applied"` or snake_case codes (e.g. `missing_units`, `credit_refund`)?
6. **Client Checkout Webhook (`/checkout`):**
   * Does the n8n checkout workflow handle single-item payloads (as currently looped by `ClientStorefrontView.jsx`) or should it accept a single cart payload with `items: [{ product_id, quantity }]`?

---

## 5. Missing Parts, Codebase Gaps & Audit Checklist

### 5.1 Missing UI Components, Bugs & Error-Handling Gaps

1. **Realtime Crash in `CaseDrawer.jsx:65`:** `systemDb().channel(...)` throws `TypeError: systemDb().channel is not a function` when opening any exception drawer. Must switch to `supabase.channel(...)` and `supabase.removeChannel(channel)`.
2. **COD Delivery Payment Update Bug in `simulatorEngine.js:246-249`:** `placeOrder()` creates COD orders with `payment_id: null` and stores `order_id` inside `payments.metadata`. `deliverOrder()` then calls `.eq('id', order.payment_id)`, which never matches the COD payment row!
3. **No Vite Proxy in `vite.config.js`:** Local n8n calls (`http://localhost:5678/webhook/...`) will fail CORS preflight from `http://localhost:5173` unless a proxy (`/n8n` → `http://localhost:5678`) or n8n CORS headers are configured.
4. **Silent/Unhandled Errors on Webhook HTTP 4xx/5xx & Saves:**
   * `n8nClient.js` throws on HTTP 4xx/5xx without emitting a failure event to `webhookToast`.
   * `App.jsx` (`handleRunReconciliation`, `handleSendDailyDigest`) and `GuardrailsView.jsx` (`handleSave`) have `try/finally` without `catch`, so HTTP errors from live webhooks or Supabase write errors do not show an inline error banner.
   * No React Error Boundary wraps `<App />` in `src/main.jsx`.
5. **Direct-DB Buttons Not Wired to n8n:** `CaseDrawer.jsx` (`Retry resolution`, `Mark manually resolved`) and `GuardrailsView.jsx` (`Save guardrails`) write straight to Supabase without calling `n8nClient.js`.
6. **Missing Procurement & Storefront Features:**
   * No UI trigger to run **W10** low-stock detection or manually create a draft PO.
   * No UI form to add or edit suppliers in `store.suppliers`.
   * `ClientStorefrontView.jsx` loops one checkout request per cart item (if item #2 fails out-of-stock, item #1 has already been submitted—no transactional rollback across cart lines).
   * No `react-router-dom` URL routes (`/shop`, `/admin`, `/admin/procurement`); only `?role=` query param for role switching.

### 5.2 Potential Schema Mismatches (React Code vs. Supabase)

| Table | Columns Assumed / Written by React Code | Potential Schema Mismatch / Risk |
| --- | --- | --- |
| `store.orders` | `id`, `customer_id`, `product_id`, `quantity`, `total_amount`, `payment_id`, `status`, `method`, `delivered_at`, `created_at` | `method` & `delivered_at` require `sql/003_store_orders_columns.sql`. Single `product_id` per row means no `order_items` table exists for multi-item carts. |
| `store.customers` | `id`, `name`, `email` (optional), `phone` (optional) | Creating a new customer in `ClientStorefrontView.jsx` inserts `email`/`phone` if typed; fails if those columns are absent in `store.customers`. |
| `store.purchase_orders` | `id`, `product_id`, `supplier_id`, `ordered_qty` (fallback reads `quantity`), `received_qty`, `unit_cost`, `total_amount` (fallback `amount`), `discrepancy_amount`, `status`, `created_at` | `localSubmitSupplierDelivery` writes `{ received_qty, discrepancy_amount, status }` and `localResolveSupplierDispute` writes `{ status, received_qty }`. If Postgres uses `quantity` instead of `ordered_qty` or `po_id` instead of `id`, reads/writes will fail. |
| `store.supplier_payments` | `id` or `payment_id`, `purchase_order_id`, `supplier_id`, `amount`, `payment_type`, `status`, `reference_no`, `created_at` | `localResolveSupplierDispute` checks `sampleRow` to choose `id` vs `payment_id`; **if the table is empty**, it defaults to `id`, which fails if the PK is `payment_id`. Filters use `purchase_order_id` (not `po_id`). |
| `store.suppliers` | `id` or `supplier_id`, `name`, `email` or `contact_email`, `phone` or `contact_phone`, `lead_time_days` | `ProcurementView.jsx` queries `.order('name')`; fails if the supplier name column is named `company_name` instead of `name`. |
| `system.decision_ledger` | `id`, `exception_id` (nullable!), `step` (optional read), `actor`, `summary`, `reason`, `created_at` | `ProcurementView` & `localTriggerDailyDigest` rely on `exception_id` being **nullable** (`NOT NULL` constraint or missing `ON DELETE` would break W9–W12 audit logs). `ProcurementView` displays `row.step` if present; `logLedger()` does not write `step`. |
| `system.exceptions` | `id`, `tenant_id`, `type`, `ref_key`, `severity`, `amount`, `status`, `confidence`, `decision`, `recommended_action`, `payload`, `created_at`, `resolved_at` | `fetchExceptions()` filters `.eq('tenant_id', 'demo')`. Any n8n workflow inserting into `system.exceptions` **must** set `tenant_id = 'demo'` or rows will be invisible in the UI. |
| `system.dashboard_kpis` & `system.run_discovery()` | Optional SQL view & function (`sql/001`, `sql/002`) | Both `system` and `store` schemas must be added to Supabase **Exposed schemas** with `anon` `GRANT` + RLS policies. |
