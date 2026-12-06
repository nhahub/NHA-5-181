# ExceptionDesk — Database Schema & Architecture Reference


## 1. High-Level Schema Overview

| Schema | Role | Objects Included |
| :--- | :--- | :--- |
| **`store`** | **Transactional E-Commerce & Supply Chain Core** | **7 Base Tables:** `customers`, `stock`, `payments`, `orders`, `suppliers`, `purchase_orders`, `supplier_payments` |
| **`system`** | **ExceptionDesk Intelligence, Governance & Reporting Core** | **5 Base Tables:** `events`, `exceptions`, `approvals`, `decision_ledger`, `settings`<br>**3 SQL Views:** `dashboard_kpis`, `dashboard_metrics`, `supplier_overview` |

### Core Design Conventions
* **Multi-Tenant Isolation:** Every base table includes `tenant_id text NOT NULL DEFAULT 'demo'`, allowing instant isolation per store/client.
* **Semantic Prefixed Primary Keys (`store.*`):** Business entities use human-readable prefixed `text` keys (`cust_...`, `prod_...`, `pay_...`, `ord_...`, `sup_...`, `po_...`, `spay_...`) for clear traceability across emails, Telegram alerts, and dashboard UIs.
* **UUID Keys (`system.*`):** Governance records (`exceptions`, `approvals`, `decision_ledger`) use `uuid PRIMARY KEY DEFAULT gen_random_uuid()`, while `events` uses external idempotency key `event_id text PRIMARY KEY`.
* **Currency Standard:** All monetary amounts default to **`EGP`** (`numeric`).

---

## 2. Schema: `store` (7 Base Tables)

### 2.1 `store.customers`
Stores registered buyer profiles for both the Client Storefront and Simulator Lab.

```text
store.customers
├── id           text        [PK, NOT NULL]               — Unique customer ID (e.g., cust_101)
├── tenant_id    text        [NOT NULL, DEFAULT 'demo']   — Tenant isolation key
├── name         text        [NOT NULL]                   — Full customer name
├── phone        text        [NULL]                       — Contact phone number (for COD/Telegram lookup)
├── email        text        [NULL]                       — Customer email address
└── created_at   timestamptz [NOT NULL, DEFAULT now()]    — Profile creation timestamp
```

---

### 2.2 `store.stock`
Tracks product catalog pricing, live warehouse inventory, and automated restock thresholds (`W10`).

```text
store.stock
├── product_id     text        [PK, NOT NULL]               — Unique SKU identifier (e.g., prod_watch)
├── tenant_id      text        [NOT NULL, DEFAULT 'demo']   — Tenant isolation key
├── name           text        [NOT NULL]                   — Product display title
├── price          numeric     [NOT NULL]                   — Customer retail selling price (EGP)
├── qty            integer     [NOT NULL, DEFAULT 0]        — Live available stock (negative = oversell)
├── supplier_id    text        [FK -> store.suppliers(id)]  — Default vendor supplying this SKU
├── cost_price     numeric     [NOT NULL, DEFAULT 0]        — Wholesale unit cost paid to supplier (EGP)
├── reorder_point  integer     [NOT NULL, DEFAULT 5]        — Low-stock threshold triggering W10 draft PO
└── reorder_qty    integer     [NOT NULL, DEFAULT 20]       — Standard batch quantity to reorder
```

---

### 2.3 `store.payments`
Records customer payment attempts and settlement states across online gateways (Paymob/card) and Cash-on-Delivery (`cod`).

```text
store.payments
├── id            text        [PK, NOT NULL]                — Payment ID (e.g., pay_...)
├── tenant_id     text        [NOT NULL, DEFAULT 'demo']    — Tenant isolation key
├── customer_id   text        [FK -> store.customers(id)]   — Paying customer
├── amount        numeric     [NOT NULL]                    — Transaction amount (EGP)
├── currency      text        [NOT NULL, DEFAULT 'EGP']     — Currency code
├── method        text        [NOT NULL, DEFAULT 'card']    — Payment method ('card' | 'cod')
├── status        text        [NOT NULL]                    — 'pending' | 'succeeded' | 'failed' | 'refunded'
├── provider_ref  text        [NULL]                        — Gateway reference ID (e.g., Paymob txn ID)
├── metadata      jsonb       [NULL, DEFAULT '{}']          — Recovery context (product_id, qty, order_id)
└── created_at    timestamptz [NOT NULL, DEFAULT now()]     — Payment timestamp
```
*Note: A payment in `'succeeded'` state without a matching `store.orders.payment_id` triggers the `payment_without_order` exception (`W1`/`W3`).*

---

### 2.4 `store.orders`
Tracks customer orders, fulfillment statuses, and Cash-on-Delivery timestamps (`W4`/`W5`).

```text
store.orders
├── id              text        [PK, NOT NULL]               — Order ID (e.g., ord_...)
├── tenant_id       text        [NOT NULL, DEFAULT 'demo']   — Tenant isolation key
├── customer_id     text        [FK -> store.customers(id)]  — Ordering customer
├── product_id      text        [FK -> store.stock(product_id)] — Ordered SKU
├── quantity        integer     [NOT NULL]                   — Units purchased (> 0)
├── total_amount    numeric     [NOT NULL]                   — Total order value (EGP)
├── payment_id      text        [FK -> store.payments(id)]   — Linked payment (nullable on initial COD)
├── status          text        [NOT NULL]                   — 'pending' | 'confirmed' | 'shipped' | 'delivered' | 'cancelled'
├── created_at      timestamptz [NOT NULL, DEFAULT now()]    — Order placement timestamp
├── payment_method  text        [NOT NULL, DEFAULT 'card']   — Core payment channel ('card' | 'cod')
├── delivered_at    timestamptz [NULL]                       — Courier delivery timestamp (for COD SLA audit)
└── method          text        [NULL, DEFAULT 'card']       — Storefront/API method alias ('card' | 'cod')
```

---

### 2.5 `store.suppliers`
Directory of B2B merchandise suppliers used by automated procurement workflows (`W10`–`W12`).

```text
store.suppliers
├── id              text        [PK, NOT NULL]               — Supplier ID (e.g., sup_alex)
├── tenant_id       text        [NOT NULL, DEFAULT 'demo']   — Tenant isolation key
├── name            text        [NOT NULL]                   — Supplier company name
├── contact_person  text        [NULL]                       — Account manager / contact name
├── email           text        [NOT NULL]                   — Vendor email for POs & dispute notices
├── phone           text        [NULL]                       — Vendor phone contact
├── payment_terms   text        [NOT NULL, DEFAULT 'net_15'] — Settlement terms (e.g., 'net_15', 'net_30')
├── lead_time_days  integer     [NOT NULL, DEFAULT 3]        — Expected delivery turnaround in days
└── created_at      timestamptz [NOT NULL, DEFAULT now()]    — Supplier onboarding timestamp
```

---

### 2.6 `store.purchase_orders`
Manages the full B2B restocking and warehouse receiving lifecycle (`W10` $\rightarrow$ `W11` $\rightarrow$ `W12`).

```text
store.purchase_orders
├── id                  text        [PK, NOT NULL]                  — Purchase Order ID (e.g., po_261120063849_tch)
├── tenant_id           text        [NOT NULL, DEFAULT 'demo']      — Tenant isolation key
├── supplier_id         text        [FK -> store.suppliers(id)]     — Target vendor
├── product_id          text        [FK -> store.stock(product_id)] — SKU being restocked
├── ordered_qty         integer     [NOT NULL]                      — Quantity requested on PO
├── received_qty        integer     [NULL]                          — Physical quantity verified at warehouse
├── unit_cost           numeric     [NOT NULL]                      — Agreed wholesale unit cost (EGP)
├── total_amount        numeric     [NOT NULL]                      — Total PO value (ordered_qty * unit_cost)
├── discrepancy_amount  numeric     [NOT NULL, DEFAULT 0]           — Financial value of missing/damaged units
├── status              text        [NOT NULL, DEFAULT 'draft']     — Lifecycle state (see below)
├── notes               text        [NULL]                          — Warehouse inspection or dispute notes
├── created_at          timestamptz [NOT NULL, DEFAULT now()]       — Draft PO creation timestamp
└── received_at         timestamptz [NULL]                          — Final warehouse check-in timestamp
```
* **Status Lifecycle:** `draft` (created by `W10`) $\rightarrow$ `sent` (approved by owner & emailed to supplier) $\rightarrow$ `received` (full delivery verified by `W11`) **OR** `qty_mismatch` / `disputed` (shortage detected by `W11`) $\rightarrow$ `received` (settled by `W12`) / `cancelled`.

---

### 2.7 `store.supplier_payments`
Controls supplier payout holds, dispute freezes (`W11`), and credit refund settlements (`W12`).

```text
store.supplier_payments
├── id                 text        [PK, NOT NULL]                     — Supplier payout ID (e.g., spay_...)
├── tenant_id          text        [NOT NULL, DEFAULT 'demo']         — Tenant isolation key
├── purchase_order_id  text        [FK -> store.purchase_orders(id)]  — Linked Purchase Order
├── supplier_id        text        [FK -> store.suppliers(id)]        — Payee supplier
├── amount             numeric     [NOT NULL]                         — Payout or credit refund amount (EGP)
├── currency           text        [NOT NULL, DEFAULT 'EGP']          — Currency code
├── payment_type       text        [NOT NULL]                         — 'full_settlement' | 'credit_refund'
├── method             text        [NOT NULL]                         — Transfer rail (e.g., 'bank_transfer', 'instapay')
├── status             text        [NOT NULL, DEFAULT 'pending']      — 'pending' | 'held_dispute' | 'paid' | 'refunded' | 'cancelled'
├── reference_no       text        [NULL]                             — Bank/InstaPay or credit memo reference
└── created_at         timestamptz [NOT NULL, DEFAULT now()]          — Record creation timestamp
```

---

## 3. Schema: `system` (5 Base Tables + 3 Views)

### 3.1 `system.events`
Idempotent webhook ingestion log ensuring duplicate gateway or storefront events are never processed twice.

```text
system.events
├── event_id     text        [PK, NOT NULL]               — External event ID (prevents duplicate processing)
├── tenant_id    text        [NOT NULL, DEFAULT 'demo']   — Tenant isolation key
├── type         text        [NOT NULL]                   — Event type (e.g., 'payment.succeeded', 'order.placed')
├── source       text        [NOT NULL]                   — Origin system ('paymob', 'storefront', 'courier')
├── occurred_at  timestamptz [NOT NULL]                   — Timestamp when event occurred upstream
├── data         jsonb       [NOT NULL, DEFAULT '{}']     — Raw JSON payload
└── received_at  timestamptz [NOT NULL, DEFAULT now()]    — Timestamp when n8n ingested the event
```

---

### 3.2 `system.exceptions`
Central anomaly queue tracking customer checkout failures, operational SLA breaches, and dead-letter errors (`W1`–`W8`).

```text
system.exceptions
├── id                  uuid        [PK, DEFAULT gen_random_uuid()] — Unique exception UUID
├── tenant_id           text        [NOT NULL, DEFAULT 'demo']      — Composite UNIQUE(tenant_id, type, ref_key)
├── type                text        [NOT NULL]                      — Composite UNIQUE: 'payment_without_order' | 'oversell' | 'duplicate_order' | 'cod_unremitted_cash' | 'api_dead_letter'
├── ref_key             text        [NOT NULL]                      — Composite UNIQUE: offending entity ID (pay_..., prod_..., ord_...)
├── status              text        [NOT NULL, DEFAULT 'new']       — 'new' | 'analyzing' | 'awaiting_approval' | 'resolved' | 'rejected' | 'needs_human' | 'failed'
├── severity            text        [NULL]                          — 'low' | 'medium' | 'high'
├── payload             jsonb       [NOT NULL, DEFAULT '{}']        — Full context, ai_reasoning, & Arabic customer_message
├── amount              numeric     [NULL, DEFAULT 0]               — Financial value at risk (EGP)
├── recommended_action  text        [NULL]                          — 'create_order_from_payment' | 'refund_payment' | 'cancel_and_refund' | 'courier_settlement_hold'
├── decision            text        [NULL]                          — Final resolution path executed
├── confidence          numeric     [NULL]                          — AI triage confidence score (0.00 – 1.00)
├── created_at          timestamptz [NOT NULL, DEFAULT now()]       — Discovery timestamp
├── resolved_at         timestamptz [NULL]                          — Closure timestamp
├── locked_at           timestamptz [NULL]                          — Concurrency lock timestamp during n8n worker execution
└── updated_at          timestamptz [NULL, DEFAULT now()]           — Last state update timestamp
```

---

### 3.3 `system.approvals`
Tracks human-in-the-loop approval requests sent via Telegram, Email, or the Web Command Center (`W7`/`W8`).

```text
system.approvals
├── id            uuid        [PK, DEFAULT gen_random_uuid()]   — Unique approval UUID
├── tenant_id     text        [NOT NULL, DEFAULT 'demo']        — Tenant isolation key
├── exception_id  uuid        [FK -> system.exceptions(id)]     — Target exception awaiting authorization
├── status        text        [NOT NULL, DEFAULT 'pending']     — 'pending' | 'approved' | 'rejected' | 'expired'
├── channel       text        [NOT NULL, DEFAULT 'telegram']    — Approval interface ('telegram' | 'web' | 'email')
├── requested_at  timestamptz [NOT NULL, DEFAULT now()]         — When approval was requested
├── decided_by    text        [NULL]                            — Identifier of approving/rejecting operator
└── decided_at    timestamptz [NULL]                            — Timestamp of human decision
```

---

### 3.4 `system.decision_ledger`
Immutable chronological audit trail recording every rule trigger, AI inference, tool action, human approval, and procurement event (`W1`–`W12`).

```text
system.decision_ledger
├── id            uuid        [PK, DEFAULT gen_random_uuid()]   — Unique ledger entry UUID
├── tenant_id     text        [NOT NULL, DEFAULT 'demo']        — Tenant isolation key
├── exception_id  uuid        [NULL, FK -> system.exceptions]   — Links to customer exception (NULL for W9–W12 procurement logs)
├── step          text        [NOT NULL]                        — Pipeline phase (e.g., 'Discovery', 'AI Triage', 'PO Approved & Sent')
├── actor         text        [NOT NULL]                        — Execution entity: 'rules' | 'ai' | 'human' | 'tool'
├── summary       text        [NOT NULL]                        — Human-readable description of action taken
├── reason        text        [NULL]                            — Justification, threshold rule, or AI explanation
└── created_at    timestamptz [NOT NULL, DEFAULT now()]         — Immutable log timestamp
```

---

### 3.5 `system.settings`
Dynamic runtime guardrails edited in the React **Guardrails** tab and read live by n8n workflows without code changes.

```text
system.settings
├── tenant_id  text   [PK part 1, NOT NULL, DEFAULT 'demo'] — Tenant isolation key
├── key        text   [PK part 2, NOT NULL]                 — Setting key ('mode', 'refund_auto_limit', 'ai_min_confidence', 'payment_grace_minutes', 'cod_confirm_minutes', 'features')
└── value      jsonb  [NOT NULL]                            — JSON configuration payload (e.g., "live" or "dry_run")
```

---

## 4. Analytical SQL Views (`system` Schema)

1. **`system.dashboard_kpis`** (Powers Top KPI Cards in `Operations`):
   * Columns: `tenant_id`, `total_discovered`, `total_resolved`, `action_required`, `revenue_recovered_egp`, `losses_prevented_egp`, `total_protected_egp`, `hours_saved`, `auto_resolution_rate_pct`.
2. **`system.dashboard_metrics`** (Summary Operational Rollup):
   * Columns: `tenant_id`, `total_discovered`, `total_resolved`, `protected_money`, `detected_exceptions`, `resolved_exceptions`, `protected_money_egp`, `pending_human_action`.
3. **`system.supplier_overview`** (Powers `W10` Low-Stock Scan & Procurement Analytics):
   * Joins `store.stock`, `store.suppliers`, latest `store.purchase_orders`, and latest `store.supplier_payments` into 25 unified columns (`tenant_id`, `product_id`, `product_name`, `current_stock`, `reorder_point`, `reorder_qty`, `is_low_stock`, `retail_price`, `cost_price`, `unit_margin`, `supplier_id`, `supplier_name`, `supplier_email`, `payment_terms`, `lead_time_days`, `latest_po_id`, `last_ordered_qty`, `last_received_qty`, `last_po_amount`, `last_discrepancy_amount`, `latest_po_status`, `latest_payment_id`, `latest_payment_type`, `latest_payment_status`, `latest_payment_amount`).

---

## 5. Entity-Relationship Summary (Foreign Key Map)

```text
store.customers (id) ◄────────── store.payments (customer_id)
       ▲                                ▲
       │                                │ (nullable for COD)
       └──────── store.orders (customer_id, payment_id, product_id) ────► store.stock (product_id)
                                                                               │
store.suppliers (id) ◄─────────────────────────────────────────────────────────┘ (supplier_id)
       ▲
       ├──────── store.purchase_orders (supplier_id, product_id) ───────► store.stock (product_id)
       │                ▲
       └──────── store.supplier_payments (supplier_id, purchase_order_id)

system.exceptions (id) ◄────┬──── system.approvals (exception_id)
                            └──── system.decision_ledger (exception_id — nullable for W9–W12)
```