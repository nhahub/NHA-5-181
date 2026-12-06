# ExceptionDesk v2.0 — End-User Operational Manual

**Audience:** Store Owners, Finance Administrators, Warehouse & Operations Staff, and Storefront Testers  
**Application URL:** `http://localhost:5173` (React Command Center)  

---

## 1. Getting Started & Role Switching

When you open **`http://localhost:5173`**, ExceptionDesk provides two distinct user experiences accessible from the **Role Switcher** in the top-right header:
1. **Admin Console (`?role=admin`):** Operational control center for monitoring anomalies, configuring AI guardrails, approving refunds/purchase orders, and inspecting live store telemetry.
2. **Client Storefront (`?role=client`):** Customer-facing e-commerce shopping interface used to place real or simulated Card and Cash-on-Delivery (COD) orders.

### Understanding System Status Banners
Whenever you trigger an action in the Admin Console or Storefront, a notification toast appears at the top of the screen:
* **Mint Green Banner:** The action successfully executed through a live **n8n webhook** (`POST /n8n/webhook/...`).
* **Amber Banner:** n8n was unreachable or inactive, so the dashboard safely executed the state update directly via its **Supabase fallback engine**.

---

## 2. Storefront Customer Guide (`Client Storefront`)

Use this view to simulate customer shopping journeys and generate live checkout events:

1. **Select Customer Profile:** Choose an existing demo customer (e.g., `cust_101` – `cust_104`) from the customer selector at the top of the storefront.
2. **Browse & Add to Cart:** Review available products, live unit prices (`EGP`), and remaining stock badges. Click **Add to Cart** on one or more items.
3. **Choose Payment Method & Place Order:**
   * Select **Card Payment** (`card`) for instant payment confirmation, or **Cash on Delivery** (`cod`) for courier cash collection upon delivery.
   * Click **Place Order**. The storefront sends `POST /n8n/webhook/sim-checkout`, recording the order and payment in Supabase and firing an `HMAC-SHA256` signed `order.created` event to `W1 - Event Intake`.

---

## 3. Store Owner & Finance Admin Guide (`Admin Console`)

### 3.1 Top Guardrail & Action Bar
Pinned across the top of the Admin Console:
* **Mode Toggle (`LIVE` vs. `DRY RUN`):**
  * **`LIVE`:** Approved resolutions execute real database mutations (creating missing orders, refunding payments, updating stock) and send Telegram/Gmail messages.
  * **`DRY RUN`:** `W3` and `W4` simulate decisions and write audit entries to `system.decision_ledger` without modifying `store.*` tables.
* **Run Discovery (`Run Reconciliation`):** Immediately triggers `W2 - Reconciliation Runner` (`POST /webhook/run-reconciliation`) to scan for orphan payments, oversells, duplicate orders, and unremitted COD deliveries.
* **Send Daily Digest:** Triggers `W9 - Daily Executive Digest` (`POST /webhook/daily-digest`) to email the current KPI summary report to the owner's inbox.

### 3.2 Operations Tab & Case Drawer (Managing Exceptions)
1. **KPI Summary Cards:** Track real-time **Revenue Recovered (EGP)**, **Losses Prevented (EGP)**, **Open Action Required**, and **Auto-Resolution Rate (%)**.
2. **Exception Queue:** Filter anomalies by status (`new`, `analyzing`, `awaiting_approval`, `resolved`, `needs_human`) or type (`payment_without_order`, `oversell`, `duplicate_order`, `cod_unremitted_cash`).
3. **Inspecting & Approving a Case (`CaseDrawer`):**
   * Click any exception row to open the slide-over **Case Drawer**.
   * Review the **Ollama AI Reasoning**, **Confidence Score**, **Recommended Tool**, **Arabic Customer Message**, and chronological **Decision Ledger** timeline.
   * For cases paused at **`awaiting_approval`**, click **Approve & execute** (or **Reject**). You can alternatively tap **Approve / Reject** directly on the inline **Telegram Bot** message sent to the owner's phone.

### 3.3 Guardrails Tab (Policy Configuration)
Adjust operational safety thresholds without editing code or n8n workflows:
* **Refund Auto-Limit (`EGP`):** Maximum refund amount eligible for autonomous execution (default: `200 EGP`). Any refund above this value requires human approval.
* **AI Minimum Confidence (`0.00 – 1.00`):** Minimum Ollama confidence score required for auto-resolution (default: `0.75`).
* **Payment Grace Window (`minutes`):** Minutes `W2` waits before flagging an unmatched payment as `payment_without_order` (default: `10` min).
* **Feature Toggles:** Enable or disable individual anomaly detectors (`payment_without_order`, `oversell`, `duplicate_order`, `cod_unremitted_cash`).

### 3.4 Store Monitor & Simulator Lab Tabs
* **Store Monitor:** Inspect live tables for `store.orders`, `store.payments`, and `store.stock` (highlighting negative-stock oversold items in red).
* **Simulator Lab:** Trigger one-click chaos scenarios (**Drop Payment**, **Duplicate Order**, **Oversell**) or mark COD orders as **Delivered / Cash Collected** to test courier SLA monitoring.

---

## 4. Warehouse & Supplier Procurement Guide (`Procurement` Tab & Forms)

ExceptionDesk automates B2B restocking and protects against supplier short-shipments across **`W10`**, **`W11`**, and **`W12`**:

1. **Low-Stock Detection & PO Approval (`W10`):**
   * When a product's stock falls to or below its `reorder_point`, `W10` creates a `draft` Purchase Order (`po_...`) and a `pending` supplier payment (`spay_...`), emailing **Approve** / **Reject** buttons to the store owner.
   * In the **Procurement** tab (or via email link), click **Approve PO** (`GET /webhook/po-decision?po_id=...&action=approve`). The PO status updates to **`sent`** and an official PO email is dispatched to the supplier.
2. **Warehouse Shipment Check-In (`W11`):**
   * When boxes arrive at the warehouse, open the **Procurement** tab, click **Check In Shipment** on a `sent` PO (or open the n8n Warehouse Arrival Form), enter the **Actual Received Quantity** and inspection notes, and submit (`POST /webhook/supplier-delivery`).
   * **Full Delivery (`received_qty == ordered_qty`):** Stock increases, PO becomes **`received`**, and supplier payment updates to **`paid`**.
   * **Shortage / Non-Delivery (`received_qty < ordered_qty`):** `W11` calculates `discrepancy_amount`, sets PO status to **`qty_mismatch`** (or **`disputed`**), freezes the vendor payout as **`held_dispute`**, and emails a shortage dispute notice to the supplier.
3. **Resolving a Supplier Dispute (`W12`):**
   * Click **Resolve Dispute** on any `qty_mismatch` or `disputed` PO (`POST /webhook/resolve-dispute`) and choose one of two settlement paths:
     * **`Missing Units Delivered`:** Restocks the remaining units, closes the PO as **`received`**, and releases the full payout (`paid`).
     * **`Credit Refund / Discount Applied`:** Deducts `discrepancy_amount` from the payout, records a `credit_refund` ledger entry, closes the PO as **`received`**, and emails a final settlement receipt.