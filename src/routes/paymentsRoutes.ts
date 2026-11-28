import { Router } from 'express';
import {
  audit,
  execRun,
  normalizeMpesaTransactionCode,
  nowStr,
  orderDetail,
  queryAll,
  queryOne,
  syncInvoices,
} from '../db/lymboSqlite.ts';
import { handleSqliteError, requirePerm, type AuthedRequest } from './routeContext.ts';

export function createPaymentsRouter(): Router {
  const router = Router();

  router.get('/api/payments', requirePerm('accounts:read'), (_req, res) => {
    try {
      res.json(
        queryAll(
          `SELECT p.*, o.order_number, c.name AS customer_name
           FROM payments p
           JOIN orders o ON o.id = p.order_id
           JOIN customers c ON c.id = o.customer_id
           ORDER BY p.id DESC`
        )
      );
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/payments', requirePerm('accounts:create'), (req: AuthedRequest, res) => {
    try {
      const { order_id, amount, method = 'mpesa', mpesa_code = null } = req.body || {};
      if (!queryOne('SELECT id FROM orders WHERE id = ?', Number(order_id))) {
        res.status(400).json({ error: 'A valid order_id is required' });
        return;
      }
      const amt = Number(amount);
      if (!Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ error: 'amount must be a positive number' });
        return;
      }
      const normalizedCode = mpesa_code ? String(mpesa_code).trim().toUpperCase() : null;
      const r = execRun(
        'INSERT INTO payments (order_id, amount, method, mpesa_code) VALUES (?, ?, ?, ?)',
        Number(order_id),
        amt,
        method,
        normalizedCode
      );
      const stamp = nowStr();
      const actorName = req.actor?.name || req.actor?.email || 'Accounts';
      execRun(
        `UPDATE orders
         SET mpesa_transaction_code = COALESCE(?, mpesa_transaction_code),
             mpesa_code_shared_via = COALESCE(mpesa_code_shared_via, 'staff'),
             mpesa_code_submitted_at = COALESCE(mpesa_code_submitted_at, ?),
             payment_verified_at = COALESCE(payment_verified_at, ?),
             payment_verified_by = COALESCE(payment_verified_by, ?)
         WHERE id = ?`,
        normalizedCode,
        stamp,
        stamp,
        actorName,
        Number(order_id)
      );
      syncInvoices();
      const created = queryOne('SELECT * FROM payments WHERE id = ?', r.lastInsertRowid);
      audit('PAYMENT_RECORDED', r.lastInsertRowid, String(normalizedCode || `PAY-${r.lastInsertRowid}`), 'payments', { order_id, amount: amt, method }, req.actor);
      res.status(201).json(created);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  // Safaricom M-Pesa Daraja STK / Paybill webhook callback handler
  router.post('/api/mpesa/callback', (req, res) => {
    try {
      const stkCallback = req.body?.Body?.stkCallback;
      if (!stkCallback || typeof stkCallback !== 'object') {
        res.status(400).json({ ok: false, error: 'Malformed Daraja callback payload' });
        return;
      }

      const resultCode = Number(stkCallback.ResultCode);
      const resultDesc = String(stkCallback.ResultDesc || '').trim();
      const checkoutRequestId = String(stkCallback.CheckoutRequestID || '').trim();
      const items = Array.isArray(stkCallback.CallbackMetadata?.Item)
        ? (stkCallback.CallbackMetadata.Item as Array<{ Name?: string; Value?: unknown }>)
        : [];

      let receiptRaw = '';
      let amount = 0;
      let accountReference = '';
      let phoneNumber = '';

      for (const item of items) {
        if (item.Name === 'MpesaReceiptNumber') receiptRaw = String(item.Value || '');
        if (item.Name === 'Amount') amount = Number(item.Value || 0);
        if (item.Name === 'BillRefNumber' || item.Name === 'AccountReference') {
          accountReference = String(item.Value || '').trim().toUpperCase();
        }
        if (item.Name === 'PhoneNumber') phoneNumber = String(item.Value || '').replace(/[^0-9]/g, '');
      }

      const explicitRef = String(
        stkCallback.AccountReference || accountReference || req.query.order_number || ''
      )
        .trim()
        .toUpperCase();

      let order = explicitRef
        ? queryOne<{ id: number; order_number: string; status: string }>(
            'SELECT id, order_number, status FROM orders WHERE UPPER(order_number) = ? LIMIT 1',
            explicitRef
          )
        : undefined;

      if (!order && checkoutRequestId) {
        const mapped = queryOne<{ order_id: number }>(
          `SELECT CAST(target_id AS INTEGER) AS order_id FROM audit_logs
           WHERE resource = 'payments' AND details LIKE ? ORDER BY id DESC LIMIT 1`,
          `%${checkoutRequestId}%`
        );
        if (mapped?.order_id) {
          order = queryOne<{ id: number; order_number: string; status: string }>(
            'SELECT id, order_number, status FROM orders WHERE id = ?',
            mapped.order_id
          );
        }
      }

      if (!order && phoneNumber.length >= 9) {
        const tail = phoneNumber.slice(-9);
        order = queryOne<{ id: number; order_number: string; status: string }>(
          `SELECT o.id, o.order_number, o.status
           FROM orders o
           JOIN customers c ON c.id = o.customer_id
           WHERE REPLACE(REPLACE(COALESCE(c.phone, ''), '+', ''), ' ', '') LIKE ?
             AND o.status NOT IN ('cancelled', 'delivered')
           ORDER BY o.id DESC LIMIT 1`,
          `%${tail}%`
        );
      }

      const darajaActor = { id: null, name: 'Safaricom Daraja Webhook', role: 'system' };

      if (resultCode !== 0) {
        audit(
          'DARAJA_CALLBACK_FAILED',
          order?.id ?? null,
          order?.order_number ?? (checkoutRequestId || 'unknown'),
          'payments',
          { resultCode, resultDesc, checkoutRequestId },
          darajaActor
        );
        res.status(200).json({
          ok: false,
          status: 'FAILED',
          resultCode,
          error: resultDesc || 'M-Pesa payment cancelled or failed',
          orderId: order?.id ?? null,
        });
        return;
      }

      const mpesaCode = normalizeMpesaTransactionCode(receiptRaw);
      if (!mpesaCode) {
        res.status(400).json({ ok: false, error: 'Missing or invalid MpesaReceiptNumber in callback' });
        return;
      }

      if (!order) {
        audit(
          'DARAJA_CALLBACK_UNMATCHED',
          null,
          mpesaCode,
          'payments',
          { mpesaCode, amount, accountReference: explicitRef, checkoutRequestId },
          darajaActor
        );
        res.status(404).json({ ok: false, error: 'Matching order not found for M-Pesa callback', mpesaCode });
        return;
      }

      const stamp = nowStr();
      execRun(
        `UPDATE orders
         SET mpesa_transaction_code = ?,
             mpesa_code_shared_via = 'daraja',
             mpesa_code_submitted_at = COALESCE(mpesa_code_submitted_at, ?),
             payment_verified_at = ?,
             payment_verified_by = 'Safaricom Daraja Webhook',
             approved_at = COALESCE(approved_at, ?),
             status = CASE WHEN status IN ('pending', 'approved') THEN 'confirmed' ELSE status END
         WHERE id = ?`,
        mpesaCode,
        stamp,
        stamp,
        stamp,
        order.id
      );

      const existingPay = queryOne<{ id: number }>(
        'SELECT id FROM payments WHERE UPPER(mpesa_code) = ? LIMIT 1',
        mpesaCode
      );
      if (!existingPay) {
        const detailBefore = orderDetail(order.id);
        const payAmount =
          Number.isFinite(amount) && amount > 0
            ? amount
            : Math.max(0, Number(detailBefore?.balance ?? detailBefore?.total ?? 0));
        if (payAmount > 0) {
          execRun(
            'INSERT INTO payments (order_id, amount, method, mpesa_code) VALUES (?, ?, ?, ?)',
            order.id,
            payAmount,
            'mpesa',
            mpesaCode
          );
          syncInvoices();
        }
      }

      audit(
        'DARAJA_CALLBACK_PAID',
        order.id,
        order.order_number,
        'payments',
        { mpesaCode, amount, checkoutRequestId, phoneNumber },
        darajaActor
      );

      res.json({
        ok: true,
        status: 'PAID',
        orderId: order.id,
        orderNumber: order.order_number,
        receipt: mpesaCode,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  return router;
}
