# ExceptionDesk — AI-Powered E-Commerce Exception Handling & Supplier Procurement Automation

[![DEPI Track](https://img.shields.io/badge/DEPI_Track-AI_Automation_with_n8n-0f766e?style=flat-square)](https://depi.gov.eg)
[![n8n Workflows](https://img.shields.io/badge/n8n_Orchestration-22_Modular_Workflows-1e3a8a?style=flat-square)](https://n8n.io)
[![Database](https://img.shields.io/badge/Supabase_PostgreSQL-12_Tables_%2B_3_Views-059669?style=flat-square)](https://supabase.com)
[![AI Engine](https://img.shields.io/badge/Local_LLM-Ollama_Guardrailed_Triage-6d28d9?style=flat-square)](https://ollama.com)
[![Frontend](https://img.shields.io/badge/Frontend-React_18_%2B_Vite_%2B_Tailwind-0891b2?style=flat-square)](https://react.dev)

**ExceptionDesk** is an event-driven operational middleware platform built for the **Digital Egypt Pioneers Initiative (DEPI) — AI Automation with n8n Track (MCIT)**. It connects an online storefront, payment gateway, courier deliveries, and third-party suppliers to a dual-schema PostgreSQL database (`store` and `system`), orchestrated by **22 modular n8n workflows** and monitored through a real-time **React 18 Command Center**.

---

## 1. Key Capabilities

* **Secure Event Intake & 4-in-1 Anomaly Discovery (`W01`, `W02`, `W02b`, `W06`):** Verifies `HMAC-SHA256` webhook signatures with a 5-minute replay-attack window, deduplicates events in `system.events`, and continuously scans for `payment_without_order`, `oversell`, `duplicate_order`, and `cod_unremitted_cash` anomalies.
* **Deterministic Policy + PII-Gated Ollama AI Triage (`W03`):** Atomically locks new exceptions (`FOR UPDATE SKIP LOCKED`), applies deterministic safety floor rules, scrubs customer PII via a fail-closed sanitization gate, queries **Ollama** for structured JSON reasoning and bilingual (Arabic/English) customer messaging, and enforces refund/confidence guardrails.
* **Dual-Channel Human-in-the-Loop Approvals & Atomic Tools (`W04`, `W05` + `Tool_01`–`Tool_06`):** Supports inline Approve/Reject buttons in **Telegram** (`sendAndWait` with timeout escalation) and Web Dashboard approval webhooks (`/webhook/approval-decision`), executing verified actions via modular sub-workflows (`Tool_01 - Check Stock`, `Tool_02 - Create Order From Payment`, `Tool_03 - Cancel Order`, `Tool_04 - Refund Payment`, `Tool_05 - Send Customer Message`, `Tool_06 - Write Decision Ledger`).
* **B2B Supplier Procurement & Executive Digest (`W09`–`W12`):** Automatically detects low-stock SKUs, generates draft purchase orders with one-click owner email approvals, audits physical warehouse check-ins, freezes vendor payouts (`held_dispute`) on delivery shortages, settles disputes via missing units or credit refunds, and emails a daily 9:00 PM executive KPI digest.
* **Dual-Role Realtime Command Center & Chaos Testing Suite (`Sim_01`, `Chaos_01`–`Chaos_03`):** Includes an **Admin Operations Console** (5 views), a **Client Storefront**, a **Checkout Event Simulator**, and **3 Chaos Fault-Injection Webhooks**.

---

## 2. Repository Structure

```text
ExceptionDesk/
├── README.md                                  # Setup, configuration, execution & API docs
├── docs/                                      # Numbered graduation deliverables (01–06)
│   ├── 01_ Project Proposal.pdf               # Approved DEPI graduation project proposal
│   ├── 02_Technical Documentation.md          # Complete engineering & workflow documentation
│   ├── 03_User Operational Manual.md          # Step-by-step end-user operational manual
│   ├── 04_Project Presentation.pdf            # Executive DEPI graduation slide deck
│   ├── 05_Project Infographic 1.pdf           # System architecture infographic (Part 1)
│   └── 06_Project Infographic 2.pdf           # Operational & KPI impact infographic (Part 2)
├── database/
│   └── Schema and Settings.md                 # Dual-schema design (12 tables, 3 views, FKs & settings)
├── workflows/                                 # All 22 exported n8n workflow JSONs (by pipeline stage)
│   ├── intake-discovery/                      # W01 (Intake), W02 (Discovery), W02b (Watchdog), W06 (Error Handler)
│   ├── ai-triage/                             # W03 (AI Triage & Policy), W03_Test (Mocked Test Suite)
│   ├── execution-approvals/                   # W04 (Resolution), W05 (Telegram Gate) + Tool_01..Tool_06
│   ├── procurement-digest/                    # W09 (Digest), W10 (Restock PO), W11 (Audit), W12 (Disputes)
│   └── simulator-chaos/                       # Sim_01 (Checkout) + Chaos_01..Chaos_03 fault injectors
└── dashboard/                                 # React 18 + Vite + Tailwind Command Center
    ├── Dashboard_README.md                    # Dashboard folder organization & local setup guide
    ├── Dashboard.md                           # Detailed UI, database & webhook integration spec
    ├── .env.example                           # Environment variable template
    ├── vite.config.js                         # Includes /n8n dev proxy to localhost:5678
    ├── sql/                                   # Optional SQL views, RPC & column helpers
    └── src/                                   # React components, hooks & hybrid n8n/Supabase clients
```

---

## 3. System Requirements & Prerequisites

| Component | Minimum Requirement | Purpose |
| :--- | :--- | :--- |
| **Node.js & npm** | Node.js `v18.0+` / npm `v9.0+` | Running the React 18 Vite development server (`localhost:5173`) |
| **n8n** | n8n `v1.60+` (Self-hosted local or Docker) | Workflow orchestration engine (`localhost:5678`) |
| **Ollama** | Ollama `v0.3+` (`llama3.1` / `qwen2.5` / `mistral`) | Local LLM inference endpoint (`http://localhost:11434`) for `W3` AI triage |
| **Supabase / PostgreSQL** | PostgreSQL `15+` with Realtime enabled | Cloud/local dual-schema database (`store` & `system`) |
| **External Accounts** | Telegram Bot Token + Gmail OAuth2 App | Owner inline approvals, customer Arabic notifications, PO & dispute emails |

---

## 4. Installation & Configuration Guide

### Step 1: Clone the Repository
```bash
git clone https://github.com/<your-org>/ExceptionDesk.git
cd ExceptionDesk
```

### Step 2: Configure Supabase Database
1. Create a Supabase project (or PostgreSQL 15 instance) and open the **SQL Editor**.
2. Follow `database/Schema and Settings.md` to provision the **`store`** schema (7 tables), **`system`** schema (5 tables + 3 views), and Realtime publications, and optionally apply the dashboard helpers in `dashboard/sql/` (`001_dashboard_kpis_view.sql`, `002_run_discovery_function.sql`, `003_store_orders_columns.sql`).
3. Update `system.settings` (`tenant_id = 'demo'`) with the active demo tester's **Telegram Chat ID** and **Email** in both `owner_telegram_id` and `channels`.

### Step 3: Start Ollama & Import n8n Workflows
1. Start Ollama locally (`ollama serve`) and ensure your configured triage model is pulled (`ollama pull llama3.1`).
2. Start n8n locally:
   ```bash
   n8n start
   ```
3. Open `http://localhost:5678` and configure credentials:
   * **Postgres Account** (Supabase connection)
   * **Ollama API / HTTP Endpoint** (`http://localhost:11434`)
   * **Telegram Bot API**
   * **Gmail OAuth2**
   * **Crypto HMAC-SHA256** (shared secret between `Sim_01` and `W01`)
4. Import the **22 JSON workflows** bottom-up (`Tool_01`–`Tool_06` first, then `W06`/`W02b`, `W05`/`W04`, `W03`, `W01`/`W02`, `W09`–`W12`, and `Sim_01`/`Chaos_01`–`Chaos_03`), bind the sub-workflow dropdowns, and toggle **Active (`ON`)** on all production workflows (keep `W03_Test - AI Triage (Mocked)` `OFF`).

### Step 4: Configure & Run the React Dashboard
See [`dashboard/Dashboard_README.md`](dashboard/Dashboard_README.md) for the complete dashboard folder structure and component breakdown. Quick start:
1. Navigate to `dashboard/` and create `.env` from `.env.example`:
   ```bash
   cd dashboard
   cp .env.example .env
   ```
2. Populate `.env`:
   ```env
   VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR-SUPABASE-ANON-KEY

   VITE_N8N_WEBHOOK_BASE_URL=/n8n/webhook
   VITE_WEBHOOK_DISCOVERY=/run-reconciliation
   VITE_WEBHOOK_CHECKOUT=/sim-checkout
   VITE_WEBHOOK_APPROVAL=/approval-decision
   VITE_WEBHOOK_PO_DECISION=/po-decision
   VITE_WEBHOOK_SUPPLIER_DELIVERY=/supplier-delivery
   VITE_WEBHOOK_RESOLVE_DISPUTE=/resolve-dispute
   VITE_WEBHOOK_DAILY_DIGEST=/daily-digest
   VITE_N8N_ADMIN_KEY=exceptiondesk-admin-2026
   ```
3. Install dependencies and start the app:
   ```bash
   npm install
   npm run dev
   ```
   Open **`http://localhost:5173`** in your browser.

---

## 5. REST Webhook API Reference

All frontend calls use `/n8n/webhook/<path>`, which Vite proxies to `http://localhost:5678/webhook/<path>`.

| Method | Endpoint | Workflow | Required Headers / Payload | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/webhook/sim-checkout` | `Sim_01 - Checkout Event Simulator` | `{ customer_id, product_id, quantity, payment_method }` | Creates synthetic order/payment and sends HMAC-signed `order.created` to `W01`. |
| `POST` | `/webhook/events` | `W01 - Event Intake & Replay Guard` | Header `x-signature`; `{ event_id, type, source, occurred_at, data }` | Verifies HMAC signature & 5-min freshness, deduplicates into `system.events`. |
| `POST` | `/webhook/run-reconciliation` | `W02 - Reconciliation & Anomaly Discovery` | Header `x-admin-key` | Scans all 4 anomaly types, inserts into `system.exceptions`, and triggers `W03`. |
| `POST` | `/webhook/approval-decision` | `W04 - Resolution Executor & Web Approval` | `{ exception_id, decision: "approved" \| "rejected" }` | Receives Admin approval/rejection from `CaseDrawer` and executes resolution. |
| `GET` | `/webhook/po-decision` | `W10 - Low-Stock PO & Owner Approval` | Query: `?po_id=<id>&action=approve\|reject` | Handles one-click owner PO approval/rejection from email or dashboard. |
| `POST` | `/webhook/supplier-delivery` | `W11 - Supplier Shipment & Payout Auditor` | `{ po_id, received_qty, notes }` | Audits warehouse check-in, updates stock, releases or freezes payout (`held_dispute`). |
| `POST` | `/webhook/resolve-dispute` | `W12 - Supplier Dispute & Credit Settlement` | `{ po_id, resolution_type, reference_no }` | Closes disputed PO via missing-unit restock or `credit_refund` and settles payout. |
| `POST` | `/webhook/daily-digest` | `W09 - Daily Executive Digest` | `{ tenant_id: "demo" }` | Aggregates customer & supplier KPIs and emails the executive HTML report. |
| `POST` | `/webhook/chaos-drop-payment` | `Chaos_01 - Drop Payment Fault` | `{ scenario: "in_stock" \| "out_of_stock" }` | Injects a 15-min-old orphan payment without an order. |
| `POST` | `/webhook/chaos-duplicate` | `Chaos_02 - Duplicate Order Fault` | `{}` | Injects two identical confirmed orders (`650 EGP`) for `cust_101`. |
| `POST` | `/webhook/chaos-oversell` | `Chaos_03 - Oversell Stock Fault` | `{}` | Injects a confirmed order while forcing `prod_watch` stock below zero. |

---

## 6. Team Members & Contributions

* **Judy Ahmed:** Event Intake (`W01`), 4-in-1 Anomaly Discovery (`W02`), Watchdog (`W02b`), Global Error Handler (`W06`).
* **Ammar Hussein:** Deterministic Policy & Ollama AI Triage Engine (`W03`) + Mocked Test Suite (`W03_Test`).
* **Amr Maher:** Telegram Approval Gate (`W05`), Live/Dry-Run & Web Approval Resolution Engine (`W04`) + 6 Atomic Tools (`Tool_01`–`Tool_06`).
* **Abdallah Mohamed:** Low-Stock PO Approvals (`W10`), Shipment Payout Auditor (`W11`), Dispute Settlement (`W12`), Daily Executive Digest (`W09`).
* **Hekmat Fahmy:** Checkout Event Simulator (`Sim_01`) & 3 Chaos Fault Injectors (`Chaos_01`–`Chaos_03`).
* **Mohamed Abdelhakim:** Dual-Role React 18 Command Center (`Admin Console` + `Client Storefront`), Supabase Realtime & Hybrid `n8nClient`.