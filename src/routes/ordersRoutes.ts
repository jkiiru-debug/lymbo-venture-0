import { Router } from 'express';
import {
  audit,
  checkOrderDispatchClearance,
  currentPrice,
  execRun,
  getDb,
  MOMBASA_DELIVERY_AREAS,
  nextDeliveryNoteNo,
  nextNumber,
  normalizeMpesaTransactionCode,
  nowStr,
  orderDetail,
  ordersList,
  queryAll,
  queryOne,
  recordEmailAuditLog,
  recordEmailLog,
  resolveOrderTransportFee,
  sendOutboxEmail,
  stockOnHand,
  syncInvoices,
  type ActorContext,
} from '../db/lymboSqlite.ts';
import {
  buildPaybillConfirmationHtml,
  dispatchEmailMessage,
  isValidDeliveryEmail,
  resolveConfiguredFromEmail,
  WEBSITE_SENDER_EMAIL,
} from '../services/emailService.ts';
import {
  createAndBroadcastPushNotification,
  EGG_GRADE_CATALOG_LABELS,
  handleSqliteError,
  requireAnyPerm,
  requirePerm,
  VALID_PUSH_EGG_GRADES,
  type AuthedRequest,
} from './routeContext.ts';

interface OrderApprovalEmailDraft {
  orderId: number;
  orderNumber: string;
  currentStatus: string;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  customerArea: string;
  customerAddress: string | null;
  recipientEmail: string;
  hasRealRecipientEmail: boolean;
  fromEmail: string;
  subject: string;
  paybillNumber: string;
  accountNumber: string;
  eggsSubtotal: number;
  transportFee: number;
  totalBilled: number;
  amountPaid: number;
  amountToPay: number;
  formattedEggsSubtotal: string;
  formattedTransportFee: string;
  formattedTotalBilled: string;
  formattedAmountPaid: string;
  formattedAmount: string;
  itemsSummary: string;
  body: string;
  htmlBody: string;
  alreadyApproved: boolean;
  alreadyEmailed: boolean;
  approvalEmailSentAt: string | null;
  approvalEmailId: number | null;
  existingOutboxId: number | null;
  existingOutboxToEmail: string | null;
  existingOutboxSubject: string | null;
  existingOutboxSentAt: string | null;
  existingOutboxBody: string | null;
  existingOutboxPaybill: string | null;
  existingOutboxAccount: string | null;
  existingOutboxAmount: number | null;
}

function formatKesCurrency(amount: number): string {
  return `KES ${Number(amount || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function buildOrderApprovalEmailDraft(orderId: number, approverName: string): OrderApprovalEmailDraft | null {
  const existing = queryOne<{
    id: number;
    order_number: string;
    customer_id: number;
    status: string;
    customer_email: string | null;
    transport_fee: number | null;
    approval_email_sent_at: string | null;
    approval_email_id: number | null;
    customer_name: string;
    customer_phone: string | null;
    customer_area: string | null;
    customer_address: string | null;
    linked_customer_email: string | null;
    account_email: string | null;
  }>(
    `SELECT o.id, o.order_number, o.customer_id, o.status, o.customer_email, o.transport_fee,
            o.approval_email_sent_at, o.approval_email_id,
            c.name AS customer_name, c.phone AS customer_phone, c.area AS customer_area, c.address AS customer_address,
            c.email AS linked_customer_email,
            (SELECT ca.email FROM customer_accounts ca WHERE ca.customer_id = c.id LIMIT 1) AS account_email
     FROM orders o
     JOIN customers c ON c.id = o.customer_id
     WHERE o.id = ?`,
    orderId
  );

  if (!existing) return null;

  const items = queryAll<{ quantity: number; unit_price: number; name: string }>(
    `SELECT oi.quantity, oi.unit_price, p.name
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?`,
    orderId
  );
  const eggsSubtotal = items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.unit_price), 0);
  const customerArea = existing.customer_area || 'Mombasa';
  const transportFee = resolveOrderTransportFee(existing.transport_fee, customerArea);
  const totalBilled = eggsSubtotal + transportFee;
  const paidRow = queryOne<{ paid: number }>(
    'SELECT COALESCE(SUM(amount), 0) AS paid FROM payments WHERE order_id = ?',
    orderId
  );
  const amountPaid = Number(paidRow?.paid || 0);
  const amountToPay = Math.max(0, totalBilled - amountPaid);
  const itemsSummary =
    items.length > 0 ? items.map((i) => `${i.quantity} x ${i.name}`).join(', ') : 'Eggs (tray of 30)';
  const paybillNumber = '625625';
  const accountNumber = '20159160';

  const candidateEmail = [existing.customer_email, existing.linked_customer_email, existing.account_email]
    .map((val) => (typeof val === 'string' ? val.trim().toLowerCase() : ''))
    .find((val) => isValidDeliveryEmail(val));
  const hasRealRecipientEmail = Boolean(candidateEmail);
  const recipientEmail = candidateEmail || '';

  const fromEmail = resolveConfiguredFromEmail();
  const formattedEggsSubtotal = formatKesCurrency(eggsSubtotal);
  const formattedTransportFee = formatKesCurrency(transportFee);
  const formattedTotalBilled = formatKesCurrency(totalBilled);
  const formattedAmountPaid = formatKesCurrency(amountPaid);
  const formattedAmount = formatKesCurrency(amountToPay);
  const subject = `Order ${existing.order_number} Approved — M-Pesa Paybill ${paybillNumber} Payment Instructions`;
  const body = [
    `Hello ${existing.customer_name},`,
    `Your Lymbo Ventures order ${existing.order_number} has been approved by ${approverName || 'Administration'}.`,
    `Order Reference: ${existing.order_number} (ID #${existing.id})`,
    `Client Summary: ${existing.customer_name} · ${customerArea}${existing.customer_address ? ` (${existing.customer_address})` : ''}`,
    `Items Summary: ${itemsSummary}`,
    `Paybill Number: ${paybillNumber} (Lymbo Ventures Ltd)`,
    `Account Number: ${accountNumber}`,
    `Cost of Eggs (Subtotal): ${formattedEggsSubtotal}`,
    `Transport Fee (${customerArea}): ${formattedTransportFee}`,
    `Total Bill (Eggs + Transport): ${formattedTotalBilled}`,
    `Amount Paid: ${formattedAmountPaid}`,
    `Amount to Be Paid: ${formattedAmount}`,
    `IMPORTANT BEFORE DISPATCH: After completing payment via Lipa na M-Pesa Paybill ${paybillNumber} / Account ${accountNumber}, please share your M-Pesa Transaction Code on our Order Tracker or via WhatsApp (+254 727 811 266). Dispatch cannot proceed until your transaction code is received and verified. Queries: 0727 811 266 or ${WEBSITE_SENDER_EMAIL}.`,
  ].join('\n');

  const htmlBody = buildPaybillConfirmationHtml({
    orderId: existing.id,
    orderNumber: existing.order_number,
    customerName: existing.customer_name,
    customerArea,
    customerAddress: existing.customer_address,
    itemsSummary,
    paybillNumber,
    accountNumber,
    formattedEggsSubtotal,
    formattedTransportFee,
    formattedTotalBilled,
    formattedAmountPaid,
    formattedAmount,
    approvedBy: approverName || 'Administration',
  });

  const existingOutbox = queryOne<{
    id: number;
    to_email: string;
    subject: string;
    body: string;
    sent_at: string;
    metadata_json: string | null;
  }>(
    "SELECT id, to_email, subject, body, sent_at, metadata_json FROM email_outbox WHERE order_id = ? AND type = 'order_approval_payment' LIMIT 1",
    orderId
  );

  let existingMeta: Record<string, unknown> | null = null;
  if (existingOutbox?.metadata_json) {
    try {
      existingMeta = JSON.parse(existingOutbox.metadata_json) as Record<string, unknown>;
    } catch {
      existingMeta = null;
    }
  }

  const alreadyApproved = existing.status === 'approved';
  const alreadyEmailed = Boolean(existing.approval_email_sent_at) || Boolean(existingOutbox);

  return {
    orderId: existing.id,
    orderNumber: existing.order_number,
    currentStatus: existing.status,
    customerId: existing.customer_id,
    customerName: existing.customer_name,
    customerPhone: existing.customer_phone,
    customerArea,
    customerAddress: existing.customer_address,
    recipientEmail,
    hasRealRecipientEmail,
    fromEmail,
    subject,
    paybillNumber,
    accountNumber,
    eggsSubtotal,
    transportFee,
    totalBilled,
    amountPaid,
    amountToPay,
    formattedEggsSubtotal,
    formattedTransportFee,
    formattedTotalBilled,
    formattedAmountPaid,
    formattedAmount,
    itemsSummary,
    body,
    htmlBody,
    alreadyApproved,
    alreadyEmailed,
    approvalEmailSentAt: existing.approval_email_sent_at ?? existingOutbox?.sent_at ?? null,
    approvalEmailId: existing.approval_email_id ?? existingOutbox?.id ?? null,
    existingOutboxId: existingOutbox?.id ?? null,
    existingOutboxToEmail: existingOutbox?.to_email ?? null,
    existingOutboxSubject: existingOutbox?.subject ?? null,
    existingOutboxSentAt: existingOutbox?.sent_at ?? null,
    existingOutboxBody: existingOutbox?.body ?? null,
    existingOutboxPaybill: existingMeta?.paybillNumber ? String(existingMeta.paybillNumber) : null,
    existingOutboxAccount: existingMeta?.accountNumber ? String(existingMeta.accountNumber) : null,
    existingOutboxAmount: existingMeta?.amountToPay !== undefined ? Number(existingMeta.amountToPay) : null,
  };
}

async function transitionOrderStatusWithApprovalEmail(params: {
  orderId: number;
  nextStatus: string;
  assignedTo?: number | null;
  source?: string | null;
  actor: ActorContext;
}): Promise<{
  found: boolean;
  previousStatus: string;
  nextStatus: string;
  emailSent: boolean;
  duplicateBlocked: boolean;
  emailError: string | null;
  outboxEmailId: number | null;
  emailPreview: {
    toEmail: string;
    subject: string;
    paybillNumber: string;
    accountNumber: string;
    amountToPay: number;
    orderNumber: string;
    sentAt: string;
  } | null;
}> {
  const db = getDb();
  const actorName = params.actor.name || params.actor.email || 'Admin';
  const stamp = nowStr();
  const isoStamp = new Date().toISOString();

  let draft: OrderApprovalEmailDraft | null;
  let previousStatus: string;
  db.exec('BEGIN IMMEDIATE');
  try {
    draft = buildOrderApprovalEmailDraft(params.orderId, actorName);
    if (!draft) {
      db.exec('COMMIT');
      return {
        found: false,
        previousStatus: '',
        nextStatus: params.nextStatus,
        emailSent: false,
        duplicateBlocked: false,
        emailError: null,
        outboxEmailId: null,
        emailPreview: null,
      };
    }

    previousStatus = draft.currentStatus;
    const updates: string[] = ['status = ?'];
    const updateArgs: unknown[] = [params.nextStatus];
    if (params.assignedTo !== undefined) {
      updates.push('assigned_to = ?');
      updateArgs.push(params.assignedTo);
    }
    if (params.source !== undefined) {
      updates.push('source = ?');
      updateArgs.push(params.source);
    }
    if (params.nextStatus === 'approved') {
      updates.push('approved_at = COALESCE(approved_at, ?)');
      updateArgs.push(stamp);
      updates.push('approved_by = COALESCE(approved_by, ?)');
      updateArgs.push(actorName);
    }

    execRun(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`, ...(updateArgs as string[]), params.orderId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  let emailSent = false;
  let duplicateBlocked = false;
  let emailError: string | null = null;
  let outboxEmailId: number | null = draft.approvalEmailId ?? null;
  let emailPreview: {
    toEmail: string;
    subject: string;
    paybillNumber: string;
    accountNumber: string;
    amountToPay: number;
    orderNumber: string;
    sentAt: string;
  } | null = null;

  if (params.nextStatus === 'approved') {
    if (draft.alreadyEmailed) {
      duplicateBlocked = true;
      const resolvedTo = draft.existingOutboxToEmail || draft.recipientEmail || 'unknown';
      const resolvedSubject = draft.existingOutboxSubject || draft.subject;
      const resolvedPaybill = draft.existingOutboxPaybill || draft.paybillNumber;
      const resolvedAccount = draft.existingOutboxAccount || draft.accountNumber;
      const resolvedAmount = draft.existingOutboxAmount ?? draft.amountToPay;
      const originalSentAt = draft.approvalEmailSentAt || draft.existingOutboxSentAt || null;

      if (draft.existingOutboxId) {
        outboxEmailId = draft.existingOutboxId;
      }
      emailPreview = {
        toEmail: resolvedTo,
        subject: resolvedSubject,
        paybillNumber: resolvedPaybill,
        accountNumber: resolvedAccount,
        amountToPay: resolvedAmount,
        orderNumber: draft.orderNumber,
        sentAt: originalSentAt || stamp,
      };

      recordEmailAuditLog({
        orderId: draft.orderId,
        orderNumber: draft.orderNumber,
        outboxEmailId: outboxEmailId ?? null,
        emailType: 'order_approval_payment',
        recipientEmail: resolvedTo,
        subject: resolvedSubject,
        status: 'duplicate_blocked',
        paybillNumber: resolvedPaybill,
        accountNumber: resolvedAccount,
        amountKes: resolvedAmount,
        actorName,
        actorRole: params.actor.role,
        reason: 'Duplicate-email guard blocked resend: confirmation email already sent',
        attemptedAt: stamp,
        sentAt: originalSentAt,
      });
    } else if (!draft.hasRealRecipientEmail) {
      emailError = 'Missing or invalid customer email address on order and customer profile.';
      recordEmailLog({
        orderId: draft.orderId,
        recipientEmail: 'missing-email',
        status: 'Failed',
        errorMessage: emailError,
        sentAt: isoStamp,
        emailType: 'paybill_confirmation',
      });
      recordEmailAuditLog({
        orderId: draft.orderId,
        orderNumber: draft.orderNumber,
        outboxEmailId: null,
        emailType: 'order_approval_payment',
        recipientEmail: 'missing-email',
        subject: draft.subject,
        status: 'failed',
        paybillNumber: draft.paybillNumber,
        accountNumber: draft.accountNumber,
        amountKes: draft.amountToPay,
        actorName,
        actorRole: params.actor.role,
        reason: emailError,
        attemptedAt: stamp,
        failedAt: stamp,
      });
    } else {
      const dispatchOutcome = await dispatchEmailMessage({
        toEmail: draft.recipientEmail,
        fromEmail: draft.fromEmail,
        subject: draft.subject,
        textBody: draft.body,
        htmlBody: draft.htmlBody,
      });

      if (!dispatchOutcome.ok) {
        emailError = dispatchOutcome.errorMessage || 'Email delivery provider returned an error.';
        recordEmailLog({
          orderId: draft.orderId,
          recipientEmail: draft.recipientEmail,
          status: 'Failed',
          errorMessage: emailError,
          sentAt: isoStamp,
          emailType: 'paybill_confirmation',
        });
        recordEmailAuditLog({
          orderId: draft.orderId,
          orderNumber: draft.orderNumber,
          outboxEmailId: null,
          emailType: 'order_approval_payment',
          recipientEmail: draft.recipientEmail,
          subject: draft.subject,
          status: 'failed',
          paybillNumber: draft.paybillNumber,
          accountNumber: draft.accountNumber,
          amountKes: draft.amountToPay,
          actorName,
          actorRole: params.actor.role,
          reason: `Dispatch failed (${dispatchOutcome.provider}): ${emailError}`,
          attemptedAt: stamp,
          failedAt: stamp,
        });
      } else {
        const metadata = {
          orderId: draft.orderId,
          orderNumber: draft.orderNumber,
          customerName: draft.customerName,
          customerPhone: draft.customerPhone,
          area: draft.customerArea,
          itemsSummary: draft.itemsSummary,
          paybillNumber: draft.paybillNumber,
          accountNumber: draft.accountNumber,
          eggsSubtotal: draft.eggsSubtotal,
          transportFee: draft.transportFee,
          totalBilled: draft.totalBilled,
          amountPaid: draft.amountPaid,
          amountToPay: draft.amountToPay,
          currency: 'KES',
          approvedBy: actorName,
          approvedAt: stamp,
          provider: dispatchOutcome.provider,
          providerMessageId: dispatchOutcome.providerMessageId ?? null,
        };

        outboxEmailId = sendOutboxEmail(draft.recipientEmail, draft.subject, 'order_approval_payment', draft.body, {
          orderId: draft.orderId,
          metadata,
        });

        const guardRes = execRun(
          'UPDATE orders SET approval_email_sent_at = ?, approval_email_id = ? WHERE id = ? AND approval_email_sent_at IS NULL',
          stamp,
          outboxEmailId,
          draft.orderId
        );
        if (guardRes.changes === 0) {
          duplicateBlocked = true;
          recordEmailAuditLog({
            orderId: draft.orderId,
            orderNumber: draft.orderNumber,
            outboxEmailId,
            emailType: 'order_approval_payment',
            recipientEmail: draft.recipientEmail,
            subject: draft.subject,
            status: 'duplicate_blocked',
            paybillNumber: draft.paybillNumber,
            accountNumber: draft.accountNumber,
            amountKes: draft.amountToPay,
            actorName,
            actorRole: params.actor.role,
            reason: 'Concurrent duplicate order approval confirmation email guard triggered',
            attemptedAt: stamp,
            sentAt: stamp,
          });
        } else {
          emailSent = true;
          emailPreview = {
            toEmail: draft.recipientEmail,
            subject: draft.subject,
            paybillNumber: draft.paybillNumber,
            accountNumber: draft.accountNumber,
            amountToPay: draft.amountToPay,
            orderNumber: draft.orderNumber,
            sentAt: stamp,
          };

          recordEmailLog({
            orderId: draft.orderId,
            recipientEmail: draft.recipientEmail,
            status: 'Success',
            errorMessage: null,
            sentAt: isoStamp,
            emailType: 'paybill_confirmation',
          });

          recordEmailAuditLog({
            orderId: draft.orderId,
            orderNumber: draft.orderNumber,
            outboxEmailId,
            emailType: 'order_approval_payment',
            recipientEmail: draft.recipientEmail,
            subject: draft.subject,
            status: 'sent',
            paybillNumber: draft.paybillNumber,
            accountNumber: draft.accountNumber,
            amountKes: draft.amountToPay,
            actorName,
            actorRole: params.actor.role,
            reason: `Order approved — Paybill confirmation email dispatched via ${dispatchOutcome.provider}`,
            attemptedAt: stamp,
            sentAt: stamp,
          });
        }
      }
    }
  }

  return {
    found: true,
    previousStatus,
    nextStatus: params.nextStatus,
    emailSent,
    duplicateBlocked,
    emailError,
    outboxEmailId,
    emailPreview,
  };
}

export function createOrdersRouter(): Router {
  const router = Router();

  router.get('/api/orders', requirePerm('orders:read'), (req, res) => {
    try {
      const filters: Record<string, string | undefined> = {};
      for (const k of ['customer_id', 'status', 'lpo_id', 'source', 'assigned_to']) {
        if (typeof req.query[k] === 'string' && req.query[k]) filters[k] = req.query[k];
      }
      res.json(ordersList(filters));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/orders/:id', requirePerm('orders:read'), (req, res) => {
    try {
      const detail = orderDetail(Number(req.params.id));
      if (!detail) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      res.json(detail);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/orders', requirePerm('orders:create'), (req: AuthedRequest, res) => {
    try {
      const {
        customer_id,
        lpo_id,
        items,
        order_date,
        status = 'pending',
        source = 'portal',
        assigned_to,
        customer_email,
        transport_fee,
      } = req.body || {};
      const cust = queryOne<Record<string, unknown>>('SELECT * FROM customers WHERE id = ?', Number(customer_id));
      if (!cust) {
        res.status(400).json({ error: 'A valid customer_id is required' });
        return;
      }
      const resolvedTransportFee =
        transport_fee !== undefined && transport_fee !== null && Number.isFinite(Number(transport_fee))
          ? Math.max(0, Number(transport_fee))
          : resolveOrderTransportFee(null, cust.area as string | null);
      const accountEmailRow = queryOne<{ email: string | null }>(
        'SELECT email FROM customer_accounts WHERE customer_id = ? LIMIT 1',
        Number(cust.id)
      );
      const resolvedOrderEmail =
        [customer_email, cust.email, accountEmailRow?.email]
          .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : ''))
          .find((v) => isValidDeliveryEmail(v)) || null;
      if (!Array.isArray(items) || !items.length) {
        res.status(400).json({ error: 'items must be a non-empty list of {product_id, quantity}' });
        return;
      }
      let lpo: Record<string, unknown> | undefined;
      if (lpo_id) {
        lpo = queryOne<Record<string, unknown>>('SELECT * FROM lpos WHERE id = ?', Number(lpo_id));
        if (!lpo) {
          res.status(400).json({ error: 'lpo_id not found' });
          return;
        }
      }

      const prepared: Array<{ pid: number; qty: number; price: number }> = [];
      for (const it of items) {
        const pid = Number(it.product_id || 1);
        const qty = Number(it.quantity);
        if (!queryOne('SELECT id FROM products WHERE id = ?', pid)) {
          res.status(400).json({ error: `Unknown product_id ${pid}` });
          return;
        }
        if (!Number.isInteger(qty) || qty <= 0) {
          res.status(400).json({ error: 'quantity must be a positive whole number' });
          return;
        }
        let price = it.unit_price != null ? Number(it.unit_price) : null;
        if (price === null) {
          price =
            lpo && Number(lpo.product_id) === pid
              ? Number(lpo.agreed_price)
              : currentPrice(pid, cust.type as 'retail' | 'institution');
        }
        if (price === null) {
          res.status(400).json({ error: `No price set for product ${pid}` });
          return;
        }
        prepared.push({ pid, qty, price });
      }

      const db = getDb();
      db.exec('BEGIN');
      let orderId = 0;
      try {
        const year = new Date().getUTCFullYear();
        const orderNo = nextNumber('orders', 'order_number', `SO-${year}-`, 3);
        const rep = assigned_to ?? req.actor!.id;
        const oRes = execRun(
          `INSERT INTO orders (order_number, customer_id, lpo_id, assigned_to, order_date, status, source, customer_email, transport_fee)
           VALUES (?, ?, ?, ?, COALESCE(?, date('now')), ?, ?, ?, ?)`,
          orderNo,
          Number(cust.id),
          lpo ? Number(lpo.id) : null,
          rep,
          order_date ?? null,
          status,
          source,
          resolvedOrderEmail,
          resolvedTransportFee
        );
        orderId = oRes.lastInsertRowid;
        for (const item of prepared) {
          execRun(
            'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
            orderId,
            item.pid,
            item.qty,
            item.price
          );
        }
        const trackingNumber = nextNumber('shipments', 'tracking_number', 'LV-TRK-', 4);
        const areaMeta = MOMBASA_DELIVERY_AREAS.find(
          (a) => a.area.toLowerCase() === String(cust.area || '').toLowerCase()
        );
        execRun(
          `INSERT INTO shipments (tracking_number, order_id, destination, carrier, status, eta)
           VALUES (?, ?, ?, 'Lymbo Fleet', 'Pending Dispatch', ?)`,
          trackingNumber,
          orderId,
          `${cust.area || 'Mombasa'}${cust.address ? ' - ' + cust.address : ''}`,
          areaMeta?.etaHours || 'Same day'
        );
        db.exec('COMMIT');
      } catch (innerErr) {
        db.exec('ROLLBACK');
        throw innerErr;
      }

      const detail = orderDetail(orderId);
      audit('ORDER_MODIFIED', orderId, detail?.order_number || null, 'orders', { method: 'POST', transportFee: resolvedTransportFee }, req.actor);
      res.status(201).json(detail);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/orders/:id/email-preview', requirePerm('orders:read'), (req: AuthedRequest, res) => {
    try {
      const oid = Number(req.params.id);
      if (!Number.isInteger(oid) || oid <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }

      const approverName = req.actor?.name || req.actor?.email || 'Administration';
      const draft = buildOrderApprovalEmailDraft(oid, approverName);
      if (!draft) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      const resolvedAmount = draft.existingOutboxAmount ?? draft.amountToPay;
      const formattedAmount = formatKesCurrency(resolvedAmount);

      res.json({
        orderId: draft.orderId,
        orderNumber: draft.orderNumber,
        currentStatus: draft.currentStatus,
        customerName: draft.customerName,
        customerPhone: draft.customerPhone,
        customerArea: draft.customerArea,
        customerAddress: draft.customerAddress,
        alreadyApproved: draft.alreadyApproved,
        alreadyEmailed: draft.alreadyEmailed,
        hasRealRecipientEmail: draft.hasRealRecipientEmail,
        approvalEmailSentAt: draft.approvalEmailSentAt,
        preview: {
          fromEmail: draft.fromEmail,
          toEmail: draft.existingOutboxToEmail || draft.recipientEmail || '',
          subject: draft.existingOutboxSubject || draft.subject,
          paybillNumber: draft.existingOutboxPaybill || draft.paybillNumber,
          accountNumber: draft.existingOutboxAccount || draft.accountNumber,
          eggsSubtotal: draft.eggsSubtotal,
          transportFee: draft.transportFee,
          totalBilled: draft.totalBilled,
          amountPaid: draft.amountPaid,
          amountToPay: resolvedAmount,
          formattedEggsSubtotal: draft.formattedEggsSubtotal,
          formattedTransportFee: draft.formattedTransportFee,
          formattedTotalBilled: draft.formattedTotalBilled,
          formattedAmountPaid: draft.formattedAmountPaid,
          formattedAmount,
          itemsSummary: draft.itemsSummary,
          body: draft.existingOutboxBody || draft.body,
          htmlBody: draft.htmlBody,
        },
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/orders/:id/approve', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
    try {
      const oid = Number(req.params.id);
      if (!Number.isInteger(oid) || oid <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }

      const result = await transitionOrderStatusWithApprovalEmail({
        orderId: oid,
        nextStatus: 'approved',
        actor: req.actor!,
      });

      if (!result.found) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      const detail = orderDetail(oid);
      audit(
        result.emailSent
          ? 'ORDER_APPROVED_EMAIL_SENT'
          : result.duplicateBlocked
          ? 'ORDER_APPROVAL_DUPLICATE_GUARD'
          : 'ORDER_APPROVED_EMAIL_FAILED',
        oid,
        detail?.order_number || null,
        'orders',
        {
          previousStatus: result.previousStatus,
          nextStatus: result.nextStatus,
          emailSent: result.emailSent,
          duplicateBlocked: result.duplicateBlocked,
          emailError: result.emailError,
          outboxEmailId: result.outboxEmailId,
        },
        req.actor
      );

      res.json({
        order: detail,
        emailSent: result.emailSent,
        duplicateBlocked: result.duplicateBlocked,
        emailError: result.emailError,
        outboxEmailId: result.outboxEmailId,
        emailPreview: result.emailPreview,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/orders/:id/resend-email', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
    try {
      const oid = Number(req.params.id);
      if (!Number.isInteger(oid) || oid <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }

      const existing = queryOne<{ id: number; status: string; approval_email_sent_at: string | null }>(
        'SELECT id, status, approval_email_sent_at FROM orders WHERE id = ?',
        oid
      );
      if (!existing) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (!['approved', 'confirmed', 'processing'].includes(existing.status)) {
        res.status(400).json({ error: 'Order must be approved before sending Paybill payment confirmation email.' });
        return;
      }

      const result = await transitionOrderStatusWithApprovalEmail({
        orderId: oid,
        nextStatus: 'approved',
        actor: req.actor!,
      });

      const detail = orderDetail(oid);
      audit(
        result.emailSent
          ? 'ORDER_APPROVED_EMAIL_SENT'
          : result.duplicateBlocked
          ? 'ORDER_APPROVAL_DUPLICATE_GUARD'
          : 'ORDER_APPROVED_EMAIL_FAILED',
        oid,
        detail?.order_number || null,
        'orders',
        {
          action: 'retry_after_failure',
          emailSent: result.emailSent,
          duplicateBlocked: result.duplicateBlocked,
          emailError: result.emailError,
        },
        req.actor
      );

      res.json({
        order: detail,
        emailSent: result.emailSent,
        duplicateBlocked: result.duplicateBlocked,
        emailError: result.emailError,
        outboxEmailId: result.outboxEmailId,
        emailPreview: result.emailPreview,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post(
    '/api/orders/:id/verify-mpesa',
    requireAnyPerm(['orders:edit', 'accounts:create', 'accounts:approve', 'dispatch:edit']),
    (req: AuthedRequest, res) => {
      try {
        const oid = Number(req.params.id);
        if (!Number.isInteger(oid) || oid <= 0) {
          res.status(400).json({ error: 'Invalid order ID' });
          return;
        }

        const mpesaCode = normalizeMpesaTransactionCode(req.body?.mpesa_code);
        if (!mpesaCode) {
          res.status(400).json({
            error: 'Enter a valid M-Pesa transaction code (8-16 alphanumeric characters, e.g. UJK92817XP)',
          });
          return;
        }

        const sharedViaRaw = String(req.body?.shared_via || 'whatsapp').trim().toLowerCase();
        const sharedVia = ['portal', 'whatsapp', 'staff', 'daraja'].includes(sharedViaRaw)
          ? sharedViaRaw
          : 'whatsapp';

        const existing = queryOne<{ id: number; status: string; approved_at: string | null }>(
          'SELECT id, status, approved_at FROM orders WHERE id = ?',
          oid
        );
        if (!existing) {
          res.status(404).json({ error: 'Order not found' });
          return;
        }
        if (existing.status === 'cancelled') {
          res.status(400).json({ error: 'Cannot verify payment on a cancelled order' });
          return;
        }
        const isApproved =
          Boolean(existing.approved_at) ||
          ['approved', 'confirmed', 'processing', 'delivered'].includes(String(existing.status).toLowerCase());
        if (!isApproved) {
          res.status(400).json({
            error: 'Order must be approved by an administrator before verifying M-Pesa payment for dispatch.',
          });
          return;
        }

        const stamp = nowStr();
        const actorName = req.actor?.name || req.actor?.email || 'Staff';

        execRun(
          `UPDATE orders
           SET mpesa_transaction_code = ?,
               mpesa_code_shared_via = ?,
               mpesa_code_submitted_at = COALESCE(mpesa_code_submitted_at, ?),
               payment_verified_at = ?,
               payment_verified_by = ?
           WHERE id = ?`,
          mpesaCode,
          sharedVia,
          stamp,
          stamp,
          actorName,
          oid
        );

        const markPaid = req.body?.mark_paid !== false;
        if (markPaid) {
          const existingPay = queryOne<{ id: number }>(
            'SELECT id FROM payments WHERE UPPER(mpesa_code) = ? LIMIT 1',
            mpesaCode
          );
          if (!existingPay) {
            const detailBefore = orderDetail(oid);
            const payAmount =
              req.body?.amount !== undefined && Number(req.body.amount) > 0
                ? Number(req.body.amount)
                : Math.max(0, Number(detailBefore?.balance ?? detailBefore?.total ?? 0));
            if (payAmount > 0) {
              execRun(
                'INSERT INTO payments (order_id, amount, method, mpesa_code) VALUES (?, ?, ?, ?)',
                oid,
                payAmount,
                'mpesa',
                mpesaCode
              );
              syncInvoices();
            }
          }
        }

        const detail = orderDetail(oid);
        audit(
          'MPESA_CODE_VERIFIED_FOR_DISPATCH',
          oid,
          detail?.order_number || null,
          'orders',
          { mpesaCode, sharedVia, verifiedBy: actorName },
          req.actor
        );
        res.json({
          ok: true,
          order: detail,
          mpesa_transaction_code: mpesaCode,
          dispatch_cleared: true,
        });
      } catch (err) {
        handleSqliteError(res, err);
      }
    }
  );

  router.put('/api/orders/:id', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
    try {
      const oid = Number(req.params.id);
      const existing = queryOne<{ id: number; status: string }>('SELECT id, status FROM orders WHERE id = ?', oid);
      if (!existing) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }

      const allowedStatuses = ['draft', 'pending', 'approved', 'confirmed', 'processing', 'delivered', 'cancelled'];
      const requestedStatus = req.body?.status !== undefined ? String(req.body.status) : existing.status;
      if (!allowedStatuses.includes(requestedStatus)) {
        res.status(400).json({ error: `status must be one of: ${allowedStatuses.join(', ')}` });
        return;
      }

      if (requestedStatus === 'processing' || requestedStatus === 'delivered') {
        const clearance = checkOrderDispatchClearance(oid);
        if (!clearance.allowed) {
          audit(
            'DISPATCH_BLOCKED_UNPAID',
            oid,
            clearance.orderNumber || null,
            'orders',
            { attemptedStatus: requestedStatus, reason: clearance.reason },
            req.actor
          );
          res.status(400).json({
            error: clearance.reason || 'Dispatch blocked until client shares M-Pesa transaction code.',
            dispatchBlocked: true,
            clearance,
          });
          return;
        }
      }

      const hasAssignedTo = req.body && req.body.assigned_to !== undefined;
      const hasSource = req.body && req.body.source !== undefined;
      const hasStatus = req.body && req.body.status !== undefined;
      if (!hasAssignedTo && !hasSource && !hasStatus) {
        res.status(400).json({ error: 'You can update: status, assigned_to, source' });
        return;
      }

      const result = await transitionOrderStatusWithApprovalEmail({
        orderId: oid,
        nextStatus: requestedStatus,
        assignedTo: hasAssignedTo ? req.body.assigned_to : undefined,
        source: hasSource ? req.body.source : undefined,
        actor: req.actor!,
      });

      const detail = orderDetail(oid);
      audit(
        result.emailSent
          ? 'ORDER_APPROVED_EMAIL_SENT'
          : result.duplicateBlocked
          ? 'ORDER_APPROVAL_DUPLICATE_GUARD'
          : result.emailError
          ? 'ORDER_APPROVED_EMAIL_FAILED'
          : 'ORDER_MODIFIED',
        oid,
        detail?.order_number || null,
        'orders',
        {
          status: detail?.status,
          emailSent: result.emailSent,
          duplicateBlocked: result.duplicateBlocked,
          emailError: result.emailError,
        },
        req.actor
      );

      res.json({
        ...detail,
        emailSent: result.emailSent,
        duplicateBlocked: result.duplicateBlocked,
        emailError: result.emailError,
        emailPreview: result.emailPreview,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/orders/batch-status', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
    try {
      const { orderIds, status } = req.body || {};
      if (!Array.isArray(orderIds) || !orderIds.length) {
        res.status(400).json({ error: 'orderIds must be a non-empty array' });
        return;
      }
      const allowedStatuses = ['draft', 'pending', 'approved', 'confirmed', 'processing', 'delivered', 'cancelled'];
      if (!allowedStatuses.includes(status)) {
        res.status(400).json({ error: `status must be one of: ${allowedStatuses.join(', ')}` });
        return;
      }
      const ids = orderIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0);
      if (!ids.length) {
        res.status(400).json({ error: 'No valid numeric order IDs provided' });
        return;
      }

      if (status === 'processing' || status === 'delivered') {
        for (const id of ids) {
          const clearance = checkOrderDispatchClearance(id);
          if (!clearance.allowed) {
            audit(
              'DISPATCH_BLOCKED_UNPAID',
              id,
              clearance.orderNumber || null,
              'orders',
              { attemptedStatus: status, batch: true, reason: clearance.reason },
              req.actor
            );
            res.status(400).json({
              error: clearance.reason || `Order #${id} cannot be dispatched without M-Pesa transaction code.`,
              dispatchBlocked: true,
              clearance,
            });
            return;
          }
        }
      }

      let emailsSent = 0;
      let duplicatesBlocked = 0;
      let emailsFailed = 0;
      for (const id of ids) {
        const outcome = await transitionOrderStatusWithApprovalEmail({
          orderId: id,
          nextStatus: status,
          actor: req.actor!,
        });
        if (outcome.emailSent) emailsSent += 1;
        if (outcome.duplicateBlocked) duplicatesBlocked += 1;
        if (outcome.emailError) emailsFailed += 1;
      }

      audit(
        'ORDER_BATCH_UPDATED',
        ids.join(','),
        `${ids.length} orders`,
        'orders',
        { status, count: ids.length, emailsSent, duplicatesBlocked, emailsFailed },
        req.actor
      );
      res.json({ updatedCount: ids.length, status, emailsSent, duplicatesBlocked, emailsFailed });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.delete('/api/orders/:id', requirePerm('orders:delete'), (req: AuthedRequest, res) => {
    try {
      const oid = Number(req.params.id);
      const existing = queryOne<{ id: number; order_number: string }>('SELECT id, order_number FROM orders WHERE id = ?', oid);
      if (!existing) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      for (const table of ['payments', 'deliveries', 'shipments', 'invoices']) {
        if (queryOne(`SELECT 1 AS x FROM ${table} WHERE order_id = ? LIMIT 1`, oid)) {
          res.status(400).json({ error: `Order already has ${table}; set status to 'cancelled' instead` });
          return;
        }
      }
      execRun('DELETE FROM order_items WHERE order_id = ?', oid);
      execRun('DELETE FROM orders WHERE id = ?', oid);
      audit('ORDER_MODIFIED', oid, existing.order_number, 'orders', { method: 'DELETE' }, req.actor);
      res.status(204).end();
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  // ============================================================================
  // DELIVERIES & STOCK MOVEMENTS
  // ============================================================================
  router.get('/api/deliveries', requirePerm('dispatch:read'), (_req, res) => {
    try {
      res.json(
        queryAll(
          `SELECT d.*, o.order_number, c.name AS customer_name
           FROM deliveries d
           JOIN orders o ON o.id = d.order_id
           JOIN customers c ON c.id = o.customer_id
           ORDER BY d.id DESC`
        )
      );
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/deliveries', requirePerm('dispatch:create'), (req: AuthedRequest, res) => {
    try {
      const {
        order_id,
        shipment_id = null,
        delivery_date = null,
        vehicle_reg = null,
        driver = null,
        quantity_delivered,
        received_by = null,
        broken_trays = 0,
        delivery_note_no = null,
        product_id = null,
      } = req.body || {};

      const order = queryOne<{ id: number }>('SELECT id FROM orders WHERE id = ?', Number(order_id));
      if (!order) {
        res.status(400).json({ error: 'A valid order_id is required' });
        return;
      }
      const clearance = checkOrderDispatchClearance(order.id);
      if (!clearance.allowed) {
        audit(
          'DISPATCH_BLOCKED_UNPAID',
          order.id,
          clearance.orderNumber || null,
          'deliveries',
          { reason: clearance.reason },
          req.actor
        );
        res.status(400).json({
          error: clearance.reason || 'Dispatch & delivery note blocked until client shares M-Pesa transaction code.',
          dispatchBlocked: true,
          clearance,
        });
        return;
      }
      const qty = Number(quantity_delivered);
      const broken = Number(broken_trays || 0);
      if (!Number.isInteger(qty) || qty <= 0 || !Number.isInteger(broken) || broken < 0) {
        res.status(400).json({ error: 'quantity_delivered must be a positive whole number' });
        return;
      }

      let pid = product_id ? Number(product_id) : null;
      if (!pid) {
        const first = queryOne<{ product_id: number }>('SELECT product_id FROM order_items WHERE order_id = ? LIMIT 1', order.id);
        pid = first?.product_id ?? 1;
      }

      const noteNo = String(delivery_note_no || '').trim() || nextDeliveryNoteNo();
      const db = getDb();
      db.exec('BEGIN');
      let deliveryId = 0;
      try {
        const dRes = execRun(
          `INSERT INTO deliveries (delivery_note_no, order_id, shipment_id, delivery_date, vehicle_reg, driver, quantity_delivered, received_by, broken_trays)
           VALUES (?, ?, ?, COALESCE(?, date('now')), ?, ?, ?, ?, ?)`,
          noteNo,
          order.id,
          shipment_id ? Number(shipment_id) : null,
          delivery_date,
          vehicle_reg,
          driver,
          qty,
          received_by,
          broken
        );
        deliveryId = dRes.lastInsertRowid;

        execRun(
          `INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note)
           VALUES (?, 'sale', ?, COALESCE(?, date('now')), ?)`,
          pid,
          -qty,
          delivery_date,
          `Delivery note ${noteNo}`
        );
        if (broken > 0) {
          execRun(
            `INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note)
             VALUES (?, 'breakage', ?, COALESCE(?, date('now')), ?)`,
            pid,
            -broken,
            delivery_date,
            `Broken on delivery note ${noteNo}`
          );
        }
        execRun("UPDATE orders SET status = 'delivered' WHERE id = ?", order.id);
        if (shipment_id) {
          execRun("UPDATE shipments SET status = 'Delivered' WHERE id = ?", Number(shipment_id));
        } else {
          execRun("UPDATE shipments SET status = 'Delivered' WHERE order_id = ?", order.id);
        }
        db.exec('COMMIT');
      } catch (innerErr) {
        db.exec('ROLLBACK');
        throw innerErr;
      }

      const created = queryOne('SELECT * FROM deliveries WHERE id = ?', deliveryId);
      audit('SHIPMENT_UPDATED', deliveryId, noteNo, 'deliveries', { order_id: order.id, qty, broken }, req.actor);
      res.status(201).json(created);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/stock', requirePerm('dispatch:read'), (_req, res) => {
    try {
      res.json(stockOnHand());
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/stock/movements', requirePerm('dispatch:read'), (_req, res) => {
    try {
      res.json(
        queryAll(
          `SELECT m.*, p.name AS product_name, s.name AS supplier_name
           FROM stock_movements m
           JOIN products p ON p.id = m.product_id
           LEFT JOIN suppliers s ON s.id = m.supplier_id
           ORDER BY m.id DESC`
        )
      );
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/stock/:kind', requirePerm('dispatch:create'), (req: AuthedRequest, res) => {
    try {
      const kind = String(req.params.kind);
      if (!['purchase', 'breakage', 'adjustment'].includes(kind)) {
        res.status(400).json({ error: 'Stock movement kind must be purchase, breakage, or adjustment' });
        return;
      }
      const {
        product_id = 1,
        sku_id = 'grade-a-retail-tray',
        quantity,
        unit_cost = null,
        supplier_id = null,
        note = null,
      } = req.body || {};
      if (!queryOne('SELECT id FROM products WHERE id = ?', Number(product_id))) {
        res.status(400).json({ error: 'A valid product_id is required' });
        return;
      }
      let qty = Number(quantity);
      if (!Number.isInteger(qty) || qty === 0) {
        res.status(400).json({ error: 'quantity must be a non-zero whole number' });
        return;
      }
      qty = kind === 'purchase' ? Math.abs(qty) : kind === 'breakage' ? -Math.abs(qty) : qty;
      const r = execRun(
        `INSERT INTO stock_movements (product_id, movement, quantity, unit_cost, supplier_id, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        Number(product_id),
        kind,
        qty,
        unit_cost != null ? Number(unit_cost) : null,
        supplier_id ? Number(supplier_id) : null,
        note
      );
      const created = queryOne<Record<string, unknown>>('SELECT * FROM stock_movements WHERE id = ?', r.lastInsertRowid);
      audit('STOCK_CHANGED', r.lastInsertRowid, kind, 'stock', { quantity: qty, sku_id, note }, req.actor);

      let pushAlert: ReturnType<typeof createAndBroadcastPushNotification> = null;
      if (kind === 'purchase' || (kind === 'adjustment' && qty > 0)) {
        const targetSku = VALID_PUSH_EGG_GRADES.has(String(sku_id))
          ? String(sku_id)
          : 'grade-a-retail-tray';
        const gradeLabel = EGG_GRADE_CATALOG_LABELS[targetSku] || 'Grade A Farm Egg Tray (30 Eggs)';
        const currentRows = stockOnHand();
        const updatedStock = Math.max(
          0,
          Number(currentRows.find((s) => s.product_id === Number(product_id))?.in_stock ?? 0)
        );
        pushAlert = createAndBroadcastPushNotification({
          eventType: 'restock',
          productId: targetSku,
          productName: gradeLabel,
          title: `Fresh Restock: ${gradeLabel}`,
          body: `+${qty} trays logged into Mombasa cold-room (${updatedStock} trays available for same-day dispatch).`,
          stockTrays: updatedStock,
          triggeredBy: req.actor?.name || 'Dispatch Desk',
        });
      }

      res.status(201).json({ ...created, pushAlert });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  return router;
}
