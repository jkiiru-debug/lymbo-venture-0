# Lymbo Ventures — Pre-Launch Manual QA Checklist

Run through every step below against a staging/sandbox deployment (`DARAJA_ENVIRONMENT="sandbox"`) before flipping production traffic.

## 1. End-to-End Order Lifecycle (Happy Path — Daraja Sandbox)

1. **Public Storefront Catalog & Order Creation**
   - Open `/` in a clean browser session.
   - Verify live egg tray prices, Mombasa delivery zone fees, and cold-room stock counts render from `/api/public/catalog`.
   - Submit an order (e.g., 5 Grade A trays, Nyali delivery zone, valid customer email & Safaricom phone number).
   - Verify `201 Created`, order status is `pending`, and Paybill instructions remain locked until admin approval.

2. **Admin Approval & Payment Confirmation Email**
   - Log in to the Staff/Admin Portal as the Super-Admin (`LYMBO_ADMIN_EMAIL`).
   - Open **Orders** and locate the new `pending` order; click **Preview Email** to verify eggs subtotal, Mombasa transport fee, Paybill `625625`, and Account `20159160`.
   - Click **Approve Order**.
   - Confirm order status changes to `approved`, `emailSent: true` (via live SMTP/Resend), and clicking **Approve** again is blocked by the duplicate-email guard.

3. **M-Pesa Sandbox Payment & Callback (`POST /api/mpesa/callback`)**
   - Trigger a Daraja sandbox STK push or POST a sandbox webhook payload (`ResultCode: 0`, `MpesaReceiptNumber`, `AccountReference: <ORDER_NUMBER>`) to `/api/mpesa/callback`.
   - Confirm order updates to `confirmed`, `mpesa_code_shared_via = 'daraja'`, `payments` row is inserted, invoice status updates to `Paid`, and `dispatch_cleared` becomes `true`.

4. **Dispatch Clearance & Marking Dispatched / Delivered**
   - Navigate to **Dispatch & Fleet** -> verify the paid order shows green dispatch clearance.
   - Assign driver/vehicle or record a Delivery Note (`POST /api/deliveries`).
   - Verify stock movement deducts delivered trays + any breakages, and order/shipment mark `Delivered`.

5. **Customer Order Tracker View**
   - Search by order number (`SO-...`) or customer phone number on the storefront Order Tracker (`GET /api/public/orders`).
   - Confirm masked customer phone, M-Pesa receipt code, invoice number, tracking number, and `Delivered` status are displayed accurately.

---

## 2. Failure & Abuse Paths

1. **Wrong M-Pesa PIN / Cancelled STK Prompt (`ResultCode !== 0`)**
   - POST a Daraja callback with `ResultCode: 1032` (`Request cancelled by user`) to `/api/mpesa/callback`.
   - Verify response returns `{ ok: false, status: "FAILED" }`, `DARAJA_CALLBACK_FAILED` is written to `audit_logs`, order stays unpaid (`dispatch_cleared: false`), and dispatch endpoints still return HTTP `400` (`dispatchBlocked: true`).

2. **SMTP / Email Down or Unconfigured in Production**
   - Set `NODE_ENV=production` with empty `SMTP_PASS` / `GMAIL_APP_PASSWORD` / `RESEND_API_KEY` (even if `EMAIL_SIMULATE_OUTBOX=true`).
   - Approve an order -> verify the server logs an explicit error, `email_logs` and `email_audit_logs` record `Failed`, the order approval itself commits without crashing, and **Retry Email** works once valid SMTP/Resend credentials are restored.

3. **Staff Account Lockout (Brute-Force Protection)**
   - Attempt 5 consecutive wrong passwords on `POST /api/auth/login` for an active staff account.
   - Confirm attempts 1–5 return `401` and `AUTH_LOGIN_BLOCKED` entries appear in `audit_logs`.
   - Attempt login a 6th time (even with the correct password) -> confirm HTTP `429` (`Too many failed login attempts. Try again in 15 minutes.`).
   - Confirm non-admin roles receive HTTP `403` when accessing `/api/admin/config`, `/api/audit-logs`, or `/api/staff/:id/audit`, and a `CRITICAL` security alert is recorded in `audit_logs`.
