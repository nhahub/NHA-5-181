# ExceptionDesk v2.0 — Master Technical Documentation

**Program:** Digital Egypt Pioneers Initiative (DEPI) — Ministry of Communications and Information Technology (MCIT)  
**Track:** AI Automation with n8n  
**Project Title:** ExceptionDesk — Event-Driven AI E-Commerce Exception Handling, Operational Governance & Supplier Procurement Automation  
**Submission Date:** December 4, 2026  

---

## Chapter 1: Project Planning & Management

### 1.1 Executive Summary & Project Scope
Modern e-commerce merchants operate across decoupled storefronts, payment gateways, courier networks, and B2B suppliers. Transient webhook drops, concurrent checkout race conditions, delayed Cash-on-Delivery (COD) remittances, and partial vendor deliveries silently erode profit margins.

**ExceptionDesk** solves both sides of operational leakage through a unified **22-workflow n8n orchestration layer**, a **dual-schema PostgreSQL database (12 base tables and 3 analytical views)** on Supabase, a **local Ollama LLM triage engine protected by deterministic guardrails**, and a **real-time React 18 Command Center**.

### 1.2 Team Roles & Engineering Ownership
Work is distributed evenly across six engineers, each owning a complete vertical slice of the production system:

| Engineer | Module Ownership | Workflows & Artifacts Delivered |
| :--- | :--- | :--- |
| **Judy Ahmed** | Event Intake, Discovery & System Reliability | `W1 - Event Intake`, `W2 - Reconciliation Runner`, `W2b - Watchdog`, `W6 - Global Error Handler` (4 Workflows) |
| **Ammar Hussein** | AI Triage, Policy Guardrails & Unit Verification | `W3 - Triage & Policy Engine` (Ollama + PII Gate), `W3 - TEST (mocked)` 10-scenario suite (2 Workflows) |
| **Amr Maher** | Approvals, Resolution Engine & Atomic Tools | `W4_resolution`, `W5_approvals` + 6 sub-workflows (`check`, `create_order_from_payment`, `cancel order`, `refund payments`, `send_message`, `Tool - write_ledger`) (8 Workflows) |
| **Abdallah Mohamed** | Supplier Procurement, Disputes & Executive Digest | `W9 - Daily Executive Digest`, `W10 - Low-Stock & Owner Approval`, `W11 - Shipment & Money Auditor`, `W12 - Dispute & Credit Settlement` (4 Workflows) |
| **Hekmat Fahmy** | Checkout Simulation & Chaos Fault Injection | `Simulator - Checkout`, `Chaos - Drop Payment`, `Chaos - Duplicate Order`, `Chaos - Oversell` (4 Workflows) |
| **Mohamed Abdelhakim** | Realtime Command Center & Client Storefront | React 18 + Tailwind + Recharts Web App (Admin Console & Client Storefront), Supabase Realtime & `n8nClient.js` |

### 1.3 Project Plan & 4-Week Gantt Schedule

```text
Task / Milestone                        | Week 1 | Week 2 | Week 3 | Week 4 |
----------------------------------------|--------|--------|--------|--------|
1. Problem Definition & DB Schema (ERD) | ██████ |        |        |        |
2. W1, W2, W2b, W6 & Chaos Suite        |        | ██████ |        |        |
3. W3 Ollama Triage & Policy Guardrails |        | ██████ |        |        |
4. W4, W5 & 6 Atomic Resolution Tools   |        |        | ██████ |        |
5. W9–W12 Supplier Procurement Suite    |        |        | ██████ |        |
6. React 18 Command Center & Storefront |        |        | ██████ |        |
7. Webhook Wiring, QA & DEPI Defense    |        |        |        | ██████ |
```

### 1.4 Risk Assessment & Mitigation Matrix

| Risk ID | Risk Description | Severity | Mitigation Control Implemented |
| :--- | :--- | :--- | :--- |
| **R-01** | Autonomous LLM issuing unsafe high-value refunds or hallucinating actions | **High** | `W3` computes a deterministic policy floor first; Ollama can only **escalate** (`auto_fix` $\rightarrow$ `request_approval`), never downgrade. Refunds above `refund_auto_limit` or confidence below `ai_min_confidence` always pause for human approval. |
| **R-02** | Customer PII leakage to LLM prompts | **High** | `W3` (`Sanitize & Build Prompt1`) strips emails, phone numbers, URLs, and long numeric IDs and enforces a fail-closed PII check before invoking Ollama. |
| **R-03** | Webhook replay attacks or duplicate event execution | **High** | `W1` validates `HMAC-SHA256` signatures and a 5-minute `occurred_at` freshness window; `system.events` (`event_id`) and `system.exceptions` (`tenant_id, type, ref_key`) enforce database uniqueness. |
| **R-04** | Paying suppliers in full despite partial warehouse shipments | **High** | `W11` checks `received_qty < ordered_qty`, computes `discrepancy_amount`, and freezes `store.supplier_payments.status = 'held_dispute'` until `W12` verifies missing units or a credit refund. |
| **R-05** | Silent cron failure or unhandled workflow crash | **Medium** | `W2b` checks `reconciliation_run` heartbeats every 5 minutes; `W6` catches any runtime error and alerts the owner on Telegram. |

### 1.5 Key Performance Indicators (KPIs)
* **Revenue Recovered (EGP):** Total monetary value of orphaned gateway payments (`payment_without_order`) automatically reconciled into confirmed orders.
* **Customer Losses Prevented (EGP):** Total value of negative-stock oversells and duplicate orders intercepted and cancelled before fulfillment.
* **Supplier Shortage Losses Prevented (EGP):** Exact financial discrepancy (`missing_qty * unit_cost`) frozen in `held_dispute` before vendor payout.
* **Auto-Resolution Rate (%):** Percentage of eligible low-risk anomalies resolved autonomously within configured guardrails without manual intervention.

---

## Chapter 2: Literature Review & Evaluation Alignment

### 2.1 Comparative Analysis of Exception Management Approaches

| Dimension | Manual Spreadsheet Reconciliation | Basic Point-to-Point Webhooks | **ExceptionDesk v2.0 (Our Solution)** |
| :--- | :--- | :--- | :--- |
| **Detection Latency** | Hours to days (end-of-month audit) | Real-time only if webhook succeeds | Sub-minute hybrid (HMAC intake + 1-min SQL reconciliation) |
| **Decision Intelligence** | Human lookup across multiple tabs | Rigid static `if/else` scripts | Deterministic policy floor + local **Ollama** structured AI triage |
| **Financial Safety** | High human fatigue & error rate | Unchecked auto-refund risk | Configurable `refund_auto_limit`, `ai_min_confidence`, and `dry_run` mode |
| **Supplier Protection** | Disconnected from warehouse receiving | None (customer-focused only) | Integrated PO approvals (`W10`), shortage payout freeze (`W11`), credit settlement (`W12`) |
| **Auditability** | Scattered emails and chat logs | Ephemeral execution logs | Immutable `system.decision_ledger` + `system.approvals` audit trail |

### 2.2 Continuous Improvements & Evaluation Alignment
During iterative development and mentor reviews, the architecture evolved from an initial 12-workflow concept into a **22-workflow modular architecture**:
1. **Local Sovereign LLM Inference:** Migrated AI triage to **Ollama** so sensitive merchant operational context stays local with zero per-token cloud API dependency while preserving strict JSON schema validation.
2. **Dual-Channel Human Approvals:** Added a Web Dashboard approval webhook (`POST /webhook/approval-decision`) on `W4_resolution` alongside Telegram inline buttons (`W5_approvals`), allowing store admins to approve cases from either interface.
3. **Future Enhancements:** Multi-tenant SaaS authentication with Row-Level Security (RLS), live courier carrier webhook integration (Bosta/Aramex), and predictive demand forecasting for dynamic reorder points.

---

## Chapter 3: Requirements Gathering

### 3.1 Stakeholder Analysis

| Stakeholder | Role in System | Primary Needs & Goals |
| :--- | :--- | :--- |
| **Store Owner / Finance Admin** | Approver & Policy Governor | Configure refund limits and AI confidence thresholds; approve high-risk refunds and POs in one click; receive daily financial KPI digests. |
| **Warehouse & Operations Staff** | Receiving & Fulfillment Operator | Record actual received PO quantities (`W11`), resolve supplier shortages (`W12`), and inspect live stock levels. |
| **Online Storefront Customer** | End Buyer | Reliable order confirmation even if gateway webhooks fail; fast, clear Arabic/English notifications on order status or refunds. |
| **Third-Party Supplier** | B2B Inventory Vendor | Clear purchase orders (`W10`), transparent shortage dispute notices (`W11`), and settlement receipts (`W12`). |

### 3.2 Functional Requirements
* **FR-01 (Event Ingestion):** Accept `HMAC-SHA256` signed JSON events (`POST /webhook/events`), reject stale timestamps (`> 5 min`), and deduplicate by `event_id`.
* **FR-02 (Multi-Anomaly Discovery):** Detect `payment_without_order`, `oversell`, `duplicate_order`, and `cod_unremitted_cash` automatically every minute and on-demand via `POST /webhook/run-reconciliation`.
* **FR-03 (Guardrailed AI Triage):** Atomically lock `new` exceptions, evaluate deterministic rules, scrub PII, invoke Ollama for structured classification/reasoning, and enforce escalation guardrails.
* **FR-04 (Dual-Channel Approval & Execution):** Route `request_approval` items to Telegram (`W5`) and Web Dashboard (`CaseDrawer` $\rightarrow$ `W4`), executing atomic DB mutations only after approval.
* **FR-05 (Supplier Procurement Lifecycle):** Generate draft POs when `stock.qty <= reorder_point`, pause for owner approval (`GET /webhook/po-decision`), freeze supplier payouts on short deliveries (`W11`), and settle disputes (`W12`).
* **FR-06 (Realtime Command Center):** Stream database changes to the React UI via Supabase Realtime and provide a Client Storefront + Chaos Simulator Lab.

### 3.3 Non-Functional Requirements
* **NFR-01 (Security & Privacy):** Cryptographic `HMAC-SHA256` payload verification, admin API key (`x-admin-key`) protection on manual triggers, and fail-closed PII redaction prior to LLM inference.
* **NFR-02 (Concurrency & Idempotency):** PostgreSQL `FOR UPDATE SKIP LOCKED` row claiming and composite `UNIQUE` constraints prevent duplicate order creation or double refunds.
* **NFR-03 (Reliability & Observability):** 5-minute watchdog heartbeat checks (`W2b`), global error trapping (`W6`), and immutable step-by-step logging in `system.decision_ledger`.
* **NFR-04 (Usability & Localization):** Sub-second UI updates via WebSockets, clear live vs. fallback status toasts, and natural Arabic customer messages.

---

## Chapter 4: System Analysis & Design

### 4.1 High-Level 4-Layer Software Architecture

```text
┌───────────────────────────┐     ┌──────────────────────────────────────────────────────────┐
│  ENTRY & CHAOS LAYER      │     │              n8n ORCHESTRATOR (22 WORKFLOWS)             │
│ • Client Storefront UI    │     │                                                          │
│ • Simulator - Checkout ───┼────►│ [L1] W1 Event Intake ─► W2 4-in-1 SQL Discovery          │
│ • 3 Chaos Fault Injectors │     │      └─ W2b Watchdog (5m) & W6 Global Error Handler      │
│ • Warehouse & Owner UIs   │     │                          │                               │
└───────────────────────────┘     │                          ▼                               │
                                  │ [L2] W3 Triage & Policy Engine (Rules + PII + Ollama)    │
┌───────────────────────────┐     │         ├── auto_fix ('executing') ──────┐               │
│  EXTERNAL & AI SERVICES   │     │         └── request_approval ──► [L3] W5 TG Approvals    │
│ • Local Ollama LLM        │◄───►│                                          │               │
│ • Telegram Bot API        │     │ [L3] W4_resolution ◄─────────────────────┘               │
│ • Gmail OAuth2 API        │     │      └─ Tools: check, create_order, cancel, refund, msg  │
└───────────────────────────┘     │                                                          │
                                  │ [L4] W10 Draft PO ─► W11 Audit/Freeze ─► W12 Settle ─► W9│
                                  └──────────────────────────┬───────────────────────────────┘
                                                             │
                                                             ▼
┌───────────────────────────┐     ┌──────────────────────────────────────────────────────────┐
│  REACT 18 COMMAND CENTER  │◄────┤            SUPABASE POSTGRESQL (12 TABLES, 3 VIEWS)      │
│ • Admin Console (5 Tabs)  │     │ • store: customers, stock, orders, payments, suppliers,  │
│ • Client Storefront       │     │          purchase_orders, supplier_payments              │
│ • Hybrid n8nClient.js     │     │ • system: events, exceptions, approvals, decision_ledger,│
└───────────────────────────┘     │           settings + 3 KPI/Overview SQL Views            │
                                  └──────────────────────────────────────────────────────────┘
```

### 4.2 Database Design & Data Modeling (ERD & Physical Schema)
ExceptionDesk separates transactional store records (`store` schema) from operational governance and audit records (`system` schema):

```text
[store.customers] 1───* [store.orders] *───1 [store.payments]
                             │
                             *───1 [store.stock] *───1 [store.suppliers]
                                        │                     │
                                        1                     1
                                        *                     *
                               [store.purchase_orders] 1───* [store.supplier_payments]

[system.events]      [system.exceptions] 1───* [system.approvals]
                            │
                            1───* [system.decision_ledger]      [system.settings]
```

* **`store` Schema (7 Base Tables):**
  1. `customers` (`id PK`, `tenant_id`, `name`, `phone`, `email`, `telegram_chat_id`, `created_at`)
  2. `stock` (`product_id PK`, `tenant_id`, `name`, `price`, `qty`, `supplier_id FK`, `cost_price`, `reorder_point`, `reorder_qty`)
  3. `payments` (`id PK`, `tenant_id`, `customer_id FK`, `amount`, `currency`, `method`, `status`, `provider_ref`, `metadata jsonb`, `created_at`)
  4. `orders` (`id PK`, `tenant_id`, `customer_id FK`, `product_id FK`, `quantity`, `total_amount`, `payment_id FK`, `status`, `payment_method`, `method`, `delivered_at`, `created_at`)
  5. `suppliers` (`id PK`, `tenant_id`, `name`, `contact_person`, `email`, `phone`, `payment_terms`, `lead_time_days`, `created_at`)
  6. `purchase_orders` (`id PK`, `tenant_id`, `supplier_id FK`, `product_id FK`, `ordered_qty`, `received_qty`, `unit_cost`, `total_amount`, `discrepancy_amount`, `status`, `notes`, `created_at`, `received_at`)
  7. `supplier_payments` (`id PK`, `tenant_id`, `purchase_order_id FK`, `supplier_id FK`, `amount`, `currency`, `payment_type`, `method`, `status`, `reference_no`, `created_at`)
* **`system` Schema (5 Base Tables + 3 Views):**
  1. `events` (`event_id PK`, `tenant_id`, `type`, `source`, `occurred_at`, `data jsonb`, `received_at`)
  2. `exceptions` (`id UUID PK`, `tenant_id`, `type`, `ref_key`, `status`, `severity`, `payload jsonb`, `amount`, `recommended_action`, `decision`, `confidence`, `created_at`, `resolved_at`, `locked_at`, `updated_at` — `UNIQUE(tenant_id, type, ref_key)`)
  3. `approvals` (`id UUID PK`, `tenant_id`, `exception_id UUID FK`, `status`, `channel`, `requested_at`, `decided_by`, `decided_at`)
  4. `decision_ledger` (`id UUID PK`, `tenant_id`, `exception_id UUID FK NULL`, `step`, `actor`, `summary`, `reason`, `created_at`)
  5. `settings` (`tenant_id PK`, `key PK`, `value jsonb`)
  6. **Views:** `system.dashboard_kpis`, `system.dashboard_metrics`, `system.supplier_overview`.

### 4.3 Data Flow, Sequence & State Transitions

#### Level-1 Data Flow & Sequence (Exception Lifecycle)
```text
Store/Chaos ──(1. DB State / Event)──► W1 / W2 ──(2. INSERT status='new')──► system.exceptions
W2 ──(3. exception_id)──► W3 Triage (Rules + PII Gate + Ollama)
  ├── [Low Risk & In Stock] ──► status='executing' ──► W4_resolution ──► Tool Sub-Workflow ──► status='resolved'
  └── [High Risk / High EGP] ─► status='awaiting_approval' ──► W5 (Telegram) / CaseDrawer (Web)
                                                                     │ (Owner Approves)
                                                                     ▼
                                                             status='executing' ──► W4_resolution ──► status='resolved'
```

#### State Machine (`system.exceptions.status`)
```text
[new] ──(W3 locks)──► [analyzing]
                         ├──(auto_fix + live)────► [executing] ──(W4)──► [verifying] ──► [resolved]
                         ├──(request_approval)───► [awaiting_approval]
                         │                            ├──(Approved)──► [executing] ──► [resolved]
                         │                            ├──(Rejected)──► [rejected]
                         │                            └──(Timeout)───► [needs_human]
                         └──(alert_only / error)─► [needs_human]
```

### 4.4 UI/UX Design & Deployment Architecture
* **UI/UX Guidelines:** High-contrast dark-slate operational command aesthetic with semantic status pills (Emerald for `resolved`/`paid`, Amber for `awaiting_approval`/`held_dispute`, Crimson for `high` severity/shortages), live toast feedback banners distinguishing **Live n8n Execution** from **Supabase Fallback**, and a one-click Role Switcher (`Admin Console` vs. `Client Storefront`).
* **Deployment Topology:** Localhost single-node runtime (`Vite` on port `5173` proxying `/n8n` $\rightarrow$ `n8n` on port `5678`, local `Ollama` on port `11434`) connected over TLS to cloud **Supabase PostgreSQL**, **Telegram Bot API**, and **Gmail API**.

---

## Chapter 5: Implementation & Engineering Standards

* **Modular Sub-Workflow Architecture:** Business mutations are isolated into 6 single-responsibility `Execute Sub-Workflow` tools (`check`, `create_order_from_payment`, `cancel order`, `refund payments`, `send_message`, `Tool - write_ledger`) so database logic is reused without duplication.
* **Naming & ID Conventions:** Prefixed deterministic identifiers (`ord_`, `pay_`, `cust_`, `prod_`, `po_`, `spay_`, `evt_`) enable instant entity recognition across SQL queries, Telegram messages, and UI drawers.
* **Security & Error Handling:** Parameterized SQL queries (`$1, $2...`) prevent SQL injection; `W6 - Global Error Handler` captures unhandled node exceptions and logs structured diagnostics to `system.decision_ledger`.

---

## Chapter 6: Testing & Quality Assurance

### 6.1 End-to-End Test Cases

| Test ID | Scenario | Input / Trigger | Expected Result | Status |
| :--- | :--- | :--- | :--- | :--- |
| **TC-01** | Healthy Card Checkout | `POST /webhook/sim-checkout` (`cust_101`, `prod_earbuds`, qty `1`) | `store.payments` (`succeeded`) & `store.orders` (`confirmed`) created; `W1` verifies HMAC and stores event in `system.events`. | **PASS** |
| **TC-02** | Orphan Payment Auto-Recovery (`in_stock`) | `POST /webhook/chaos-drop-payment` (`{"scenario":"in_stock"}`) + `W2` | `W2` creates `payment_without_order`; `W3` recommends `create_order_from_payment`; `W4` creates `ord_auto_...`, sends Arabic Telegram message, marks `resolved`. | **PASS** |
| **TC-03** | Orphan Payment Out-of-Stock Approval | `POST /webhook/chaos-drop-payment` (`{"scenario":"out_of_stock"}`) + `W2` | `W3` detects stock shortage and escalates to `awaiting_approval`; Admin approves in `CaseDrawer` or Telegram; `W4` refunds payment (`refunded`). | **PASS** |
| **TC-04** | Negative-Stock Oversell Interception | `POST /webhook/chaos-oversell` + `W2` | `W2` detects `qty < 0` (`high` severity); `W3` forces `request_approval` (`cancel_and_refund`); approval cancels order and refunds payment. | **PASS** |
| **TC-05** | Duplicate Order Refund | `POST /webhook/chaos-duplicate` + `W2` | `W2` detects duplicate order within 24h; `W3` evaluates `amount <= refund_auto_limit` and executes `cancel_and_refund`. | **PASS** |
| **TC-06** | W3 Mocked Policy & Guardrail Suite | `W3 - TEST (mocked)` across 10 scenarios (`llm_down`, `low_confidence`, `save_fails`, etc.) | Deterministic safety floor overrides LLM failure/low confidence into `request_approval` (`needs_human` on save error). | **PASS** |
| **TC-07** | Supplier PO & Shortage Payout Freeze | `W10` low-stock PO $\rightarrow$ `GET /webhook/po-decision?action=approve` $\rightarrow$ `W11` (`7` of `10` received) $\rightarrow$ `W12` credit settlement | `W10` sends PO; `W11` sets `qty_mismatch` & freezes payout (`held_dispute`); `W12` issues `credit_refund` and settles net payout (`paid`). | **PASS** |

### 6.2 Integration Bug Reports & Resolutions

| Bug ID | Component | Issue Identified | Resolution Applied |
| :--- | :--- | :--- | :--- |
| **BUG-01** | `W2` / `W3` / `W6` | Shared sub-workflow `Tool - write_ledger` (`sA8yYFcZH4sf6q9u`) was missing from exported team folders. | Created `Tool - write_ledger.json` (`Execute Sub-workflow Trigger` $\rightarrow$ `Postgres INSERT`) and bound all callers. |
| **BUG-02** | `W2` $\rightarrow$ `W3` | `W2` ended at a `noOp` node and `W3` lacked an `Execute Sub-workflow Trigger`. | Added `Execute Sub-workflow Trigger` to `W3` and wired `W2`'s `Call W3` node to pass `exception_id`. |
| **BUG-03** | `W9 - Daily Executive Digest` | `Aggregate Daily KPIs` filtered open exceptions on `('open', 'pending_approval', 'escalated')`, returning `0`. | Updated SQL filter to include active pipeline states (`'new'`, `'analyzing'`, `'executing'`, `'verifying'`, `'awaiting_approval'`, `'needs_human'`). |
| **BUG-04** | `W4_resolution` & `CaseDrawer` | Dashboard `Approve & execute` button posted to `/webhook/approval-decision`, which had no n8n listener, and `CaseDrawer` threw `systemDb().channel is not a function`. | Added `POST /webhook/approval-decision` webhook branch to `W4_resolution` and fixed `CaseDrawer.jsx` to subscribe via `supabase.channel(...)`. |
| **BUG-05** | `W11 - Shipment Auditor` | Re-submitting check-in for an already processed PO could re-increment `store.stock.qty`. | Added `AND po.status = 'sent'` guard to `Load PO & Payment Details`. |
| **BUG-06** | `W5_approvals` | 30-minute schedule proceeded to `Ask Owner` even when `Claim Approval` returned 0 rows. | Added `Has Claimed Approval?` (`IF` `$json.id` not empty) gate immediately after `Claim Approval`. |