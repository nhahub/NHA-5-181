# ExceptionDesk Dashboard — Folder Organization & Frontend Guide

**Dual-Role React 18 + Vite + Tailwind Command Center** (`Admin Operations Console` + `Client Storefront`) with live Supabase Realtime updates and hybrid n8n webhook execution.

---

## 1. Dashboard Folder Organization

```text
dashboard/
├── Dashboard_README.md                  # This file — dashboard structure & local setup
├── Dashboard.md                         # Detailed UI, Supabase query & webhook contract reference
├── .env.example                         # Environment template (Supabase + n8n webhook paths)
├── .gitignore                           # Ignores node_modules, dist, .env, .env.local
├── index.html                           # App shell loading IBM Plex Sans / Mono & src/main.jsx
├── package.json                         # React 18, Vite 5, Tailwind 3, Recharts, Lucide, Supabase JS
├── package-lock.json                    # Locked npm dependency tree
├── postcss.config.js                    # PostCSS + Autoprefixer configuration
├── tailwind.config.js                   # Custom hull & signal dark-mode design tokens
├── vite.config.js                       # Dev server (port 5173) + /n8n -> localhost:5678 proxy
├── sql/                                 # Optional Supabase SQL helpers for the UI
│   ├── 001_dashboard_kpis_view.sql      # Creates system.dashboard_kpis view for KPI cards
│   ├── 002_run_discovery_function.sql   # Creates system.run_discovery() RPC fallback
│   └── 003_store_orders_columns.sql     # Adds method & delivered_at columns to store.orders
└── src/
    ├── main.jsx                         # React root mount
    ├── index.css                        # Global Tailwind styles, tabular figures & pulse animation
    ├── App.jsx                          # Root shell, Role Switcher, Webhook Toast, Realtime & Tabs
    ├── lib/                             # Data, webhook & fallback simulation services
    │   ├── supabase.js                  # Supabase client + systemDb() / storeDb() schema helpers
    │   ├── n8nClient.js                 # Hybrid webhook client (live n8n + x-admin-key + fallback)
    │   └── simulatorEngine.js           # Safe local Supabase fallback mutations & chaos injectors
    └── components/                      # Modular UI views & drawers
        ├── TopGuardrailBar.jsx          # Mode indicator, policy summary, Digest & Reconciliation actions
        ├── KpiCards.jsx                 # At-risk EGP, revenue recovered, losses prevented & auto-fix rate
        ├── ExceptionsInsights.jsx       # Recharts donut & bar charts (by type and status)
        ├── ExceptionsTable.jsx          # Filterable exception queue with lifecycle stepper & confidence bar
        ├── CaseDrawer.jsx               # Slide-over drawer: stock context, AI reasoning, RTL msg, Approve/Reject & ledger
        ├── GuardrailsView.jsx           # Live/Dry-run toggle, threshold sliders & anomaly feature flags
        ├── StoreMonitorView.jsx         # Live read-only monitor for stock, orders & orphan payments
        ├── ProcurementView.jsx          # W9–W12 PO approvals, shipment check-in, dispute modals & vendor ledger
        ├── SimulatorLabView.jsx         # Checkout simulator, COD courier delivery & 6 chaos fault injectors
        └── ClientStorefrontView.jsx     # Customer storefront: account selector, catalog, cart & order history
```

---

## 2. Architecture of `src/` Modules

### `src/App.jsx` (Root Application Shell)
* **Role Switcher (`?role=admin` | `?role=client`):** Toggles between the **Admin Console** (5 tabs) and the **Client Storefront** without a page reload.
* **Live Subscriptions:** Listens to `system.exceptions` and `system.settings` via `supabase.channel(...)` and refreshes KPIs automatically.
* **Webhook Status Banner:** Subscribes to `n8nClient.js` events to display whether each action hit a **Live n8n Webhook** or fell back safely to `simulatorEngine.js`.

### `src/lib/` (Core Services)
* **`supabase.js`:** Initializes `@supabase/supabase-js` and exports `systemDb()` (`supabase.schema('system')`) and `storeDb()` (`supabase.schema('store')`) for `TENANT_ID = 'demo'`.
* **`n8nClient.js`:** Calls `/n8n/webhook/<path>` (proxied by `vite.config.js` to `http://localhost:5678/webhook/<path>` to avoid CORS). Automatically attaches `x-admin-key` when `VITE_N8N_ADMIN_KEY` is configured, uses a `4000ms` timeout, and runs `localFallbackFn` on offline/placeholder/network errors while surfacing HTTP `4xx`/`5xx` errors directly.
* **`simulatorEngine.js`:** Implements local Supabase fallbacks for approvals (`approveAndExecute`, `rejectException`), guardrails persistence (`saveSettings`), checkout/COD delivery (`placeOrder`, `deliverOrder`), 6 chaos fault injectors, and `W9`–`W12` procurement actions.

### `src/components/` (Admin Tabs & Customer Views)
1. **`Operations` Tab:** `TopGuardrailBar` + `KpiCards` + `ExceptionsInsights` + `ExceptionsTable` + `CaseDrawer` (with live `decision_ledger` Realtime subscription).
2. **`Guardrails` Tab (`GuardrailsView.jsx`):** Edits `system.settings` (`mode`, `refund_auto_limit`, `ai_min_confidence`, `payment_grace_minutes`, `cod_confirm_minutes`, `features`).
3. **`Store monitor` Tab (`StoreMonitorView.jsx`):** Subscribes to `store.stock`, `store.orders`, and `store.payments`, highlighting orphan payments with no linked order.
4. **`Procurement` Tab (`ProcurementView.jsx`):** Manages `W10` draft PO approvals (`GET /webhook/po-decision`), `W11` shipment check-ins (`POST /webhook/supplier-delivery`), `W12` dispute settlements (`POST /webhook/resolve-dispute`), and `store.suppliers` / `store.supplier_payments`.
5. **`Simulator lab` Tab (`SimulatorLabView.jsx`):** Triggers synthetic checkouts, COD deliveries (collected vs. unremitted), and 6 chaos scenarios.
6. **`Client Storefront` (`ClientStorefrontView.jsx`):** Customer account creation, stock-aware catalog, `localStorage` cart, and live `POST /webhook/sim-checkout` order placement.

---

## 3. Local Setup & Running

```bash
cd dashboard
cp .env.example .env
npm install
npm run dev
```

* Opens at **`http://localhost:5173`** (`?role=admin` by default, or `?role=client` for the storefront).
* `vite.config.js` proxies all `/n8n/*` requests to `http://localhost:5678/*`.
* Populate `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `dashboard/.env` before starting.

---

## 4. Security Notes

* Use **only** the public Supabase **`anon` / publishable key** (`VITE_SUPABASE_ANON_KEY`) in `.env` — never place a `service_role` key in frontend code.
* `.env` and `.env.local` are excluded by `dashboard/.gitignore`; only `.env.example` should be committed to GitHub.
* Ensure both `store` and `system` schemas are exposed in Supabase API settings with appropriate `anon` grants/RLS policies.
