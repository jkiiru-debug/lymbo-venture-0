import { Router } from 'express';
import {
  audit,
  checkOrderDispatchClearance,
  execRun,
  hasPerm,
  nextNumber,
  nowStr,
  queryAll,
  queryOne,
  resolveOrderTransportFee,
  syncInvoices,
} from '../db/lymboSqlite.ts';
import { handleSqliteError, requirePerm, type AuthedRequest } from './routeContext.ts';

interface ResourceSpec {
  table: string;
  cols: string[];
  required: string[];
  family: string;
  auditAction: string;
  allowDelete: boolean;
}

const RESOURCES: Record<string, ResourceSpec> = {
  products: { table: 'products', cols: ['name', 'unit', 'active'], required: ['name'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  prices: { table: 'prices', cols: ['product_id', 'customer_type', 'price', 'effective_from'], required: ['product_id', 'price'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  customers: { table: 'customers', cols: ['name', 'type', 'phone', 'email', 'area', 'address'], required: ['name'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  lpos: { table: 'lpos', cols: ['customer_id', 'lpo_number', 'product_id', 'agreed_price', 'note'], required: ['customer_id', 'lpo_number', 'product_id', 'agreed_price'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  lpo_allocations: { table: 'lpo_allocations', cols: ['lpo_id', 'period', 'quantity'], required: ['lpo_id', 'period', 'quantity'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  suppliers: { table: 'suppliers', cols: ['name', 'phone'], required: ['name'], family: 'dispatch', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  shipments: { table: 'shipments', cols: ['tracking_number', 'order_id', 'destination', 'carrier', 'status', 'vehicle_reg', 'driver', 'eta'], required: ['destination'], family: 'dispatch', auditAction: 'SHIPMENT_UPDATED', allowDelete: true },
  expenses: { table: 'expenses', cols: ['category', 'amount', 'spent_on', 'note'], required: ['category', 'amount'], family: 'accounts', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  invoices: { table: 'invoices', cols: ['customer_id', 'order_id', 'total', 'status', 'issue_date', 'due_date', 'items_summary'], required: ['order_id'], family: 'accounts', auditAction: 'INVOICE_MODIFIED', allowDelete: true },
  tickets: { table: 'support_tickets', cols: ['customer_id', 'customer_name', 'subject', 'priority', 'status', 'assigned_to', 'ai_suggested_resolution'], required: ['subject'], family: 'support', auditAction: 'TICKET_MODIFIED', allowDelete: false },
};

function firstLabel(row: unknown): string | null {
  if (!row || typeof row !== 'object') return null;
  const rec = row as Record<string, unknown>;
  for (const k of ['order_number', 'invoice_number', 'ticket_number', 'tracking_number', 'delivery_note_no', 'lpo_number', 'name', 'full_name', 'subject']) {
    if (rec[k]) return String(rec[k]);
  }
  return null;
}

export function createCrudRouter(): Router {
  const router = Router();

  // Enriched Shipments list showing dispatch clearance (M-Pesa transaction code check)
  router.get('/api/shipments', requirePerm('dispatch:read'), (_req, res) => {
    try {
      const rows = queryAll<Record<string, unknown>>(
        `SELECT s.*,
                o.order_number,
                o.status AS order_status,
                o.approved_at,
                o.transport_fee,
                o.mpesa_transaction_code,
                o.mpesa_code_shared_via,
                o.mpesa_code_submitted_at,
                o.payment_verified_at,
                o.payment_verified_by,
                c.name AS customer_name,
                c.phone AS customer_phone,
                c.area AS customer_area,
                COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS eggs_subtotal,
                COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid_amount,
                (SELECT mpesa_code FROM payments WHERE order_id = o.id AND mpesa_code IS NOT NULL AND TRIM(mpesa_code) != '' ORDER BY id DESC LIMIT 1) AS payment_mpesa_code
         FROM shipments s
         LEFT JOIN orders o ON o.id = s.order_id
         LEFT JOIN customers c ON c.id = o.customer_id
         ORDER BY s.id DESC`
      );

      const enriched = rows.map((r) => {
        if (!r.order_id) {
          return {
            ...r,
            eggs_subtotal: 0,
            transport_fee: 0,
            total_bill: 0,
            paid_amount: 0,
            dispatch_cleared: false,
            dispatch_block_reason: 'Shipment is not linked to an approved & paid order.',
          };
        }
        const clearance = checkOrderDispatchClearance(Number(r.order_id));
        return {
          ...r,
          eggs_subtotal: clearance.eggsSubtotal,
          transport_fee: clearance.transportFee,
          total_bill: clearance.totalBill,
          paid_amount: clearance.paidAmount,
          balance: clearance.balance,
          mpesa_transaction_code: clearance.mpesaTransactionCode,
          mpesa_code_shared_via: clearance.mpesaCodeSharedVia,
          mpesa_code_submitted_at: clearance.mpesaCodeSubmittedAt,
          payment_verified_at: clearance.paymentVerifiedAt,
          payment_verified_by: clearance.paymentVerifiedBy,
          dispatch_cleared: clearance.allowed,
          dispatch_block_reason: clearance.reason,
        };
      });

      res.json(enriched);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  for (const [resName, spec] of Object.entries(RESOURCES)) {
    if (resName !== 'shipments') {
      router.get(`/api/${resName}`, requirePerm(`${spec.family}:read`), (req, res) => {
        try {
          if (resName === 'invoices') {
            syncInvoices();
          }
          const where: string[] = [];
          const params: unknown[] = [];
          for (const [key, val] of Object.entries(req.query)) {
            if ((spec.cols.includes(key) || key === 'id') && typeof val === 'string' && val) {
              where.push(`${key} = ?`);
              params.push(val);
            }
          }
          const sql = `SELECT * FROM ${spec.table} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC`;
          res.json(queryAll(sql, ...params));
        } catch (err) {
          handleSqliteError(res, err);
        }
      });
    }

    router.get(`/api/${resName}/:id`, requirePerm(`${spec.family}:read`), (req, res) => {
      try {
        const row = queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, Number(req.params.id));
        if (!row) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        res.json(row);
      } catch (err) {
        handleSqliteError(res, err);
      }
    });

    router.post(`/api/${resName}`, requirePerm(`${spec.family}:create`), (req: AuthedRequest, res) => {
      try {
        const data = { ...(req.body || {}) };
        if (resName === 'shipments') {
          const requestedStatus = String(data.status || 'Pending Dispatch');
          if (requestedStatus !== 'Pending Dispatch' && requestedStatus !== 'Cancelled') {
            const linkedOrderId = Number(data.order_id || 0);
            if (!linkedOrderId) {
              res.status(400).json({
                error: 'Cannot dispatch a shipment without an approved order and client M-Pesa transaction code.',
                dispatchBlocked: true,
              });
              return;
            }
            const clearance = checkOrderDispatchClearance(linkedOrderId);
            if (!clearance.allowed) {
              audit(
                'DISPATCH_BLOCKED_UNPAID',
                linkedOrderId,
                clearance.orderNumber || null,
                'shipments',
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
          data.tracking_number = data.tracking_number || nextNumber('shipments', 'tracking_number', 'LV-TRK-', 4);
        } else if (resName === 'invoices') {
          const order = queryOne<Record<string, unknown>>('SELECT * FROM orders WHERE id = ?', Number(data.order_id));
          if (!order) {
            res.status(400).json({ error: 'A valid order_id is required' });
            return;
          }
          const custArea = queryOne<{ area: string | null }>('SELECT area FROM customers WHERE id = ?', Number(order.customer_id));
          const items = queryAll<{ quantity: number; unit_price: number; name: string }>(
            'SELECT oi.quantity, oi.unit_price, p.name FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?',
            Number(order.id)
          );
          const eggsSubtotal = items.reduce((a, i) => a + i.quantity * i.unit_price, 0);
          const transportFee = resolveOrderTransportFee(order.transport_fee as number | null, custArea?.area);
          const total = data.total != null ? Number(data.total) : eggsSubtotal + transportFee;
          if (!Number.isFinite(total) || total <= 0) {
            res.status(400).json({ error: 'Invoice total must be above zero' });
            return;
          }
          const summary =
            data.items_summary ||
            `${items.map((i) => `${i.quantity} x ${i.name}`).join(', ')}${
              transportFee > 0 ? ` + Transport (${custArea?.area || 'Mombasa'}: KES ${transportFee})` : ''
            }`;
          const year = new Date().getUTCFullYear();
          const invNo = nextNumber('invoices', 'invoice_number', `INV-${year}-`, 4);
          const r = execRun(
            `INSERT INTO invoices (invoice_number, customer_id, order_id, total, issue_date, due_date, items_summary)
             VALUES (?, ?, ?, ?, COALESCE(?, date('now')), COALESCE(?, date('now', '+14 days')), ?)`,
            invNo,
            Number(order.customer_id),
            Number(order.id),
            total,
            data.issue_date ?? null,
            data.due_date ?? null,
            summary
          );
          syncInvoices();
          const created = queryOne('SELECT * FROM invoices WHERE id = ?', r.lastInsertRowid);
          audit('INVOICE_GENERATED', r.lastInsertRowid, invNo, 'invoices', { order_id: order.id, total }, req.actor);
          res.status(201).json(created);
          return;
        } else if (resName === 'tickets') {
          if (!data.subject) {
            res.status(400).json({ error: 'Missing: subject' });
            return;
          }
          if (data.customer_id && !data.customer_name) {
            const cust = queryOne<{ name: string }>('SELECT name FROM customers WHERE id = ?', Number(data.customer_id));
            if (cust) data.customer_name = cust.name;
          }
          const ticketNo = nextNumber('support_tickets', 'ticket_number', 'SUP-', 4);
          const cols = ['customer_id', 'customer_name', 'subject', 'priority', 'status', 'assigned_to', 'ai_suggested_resolution'];
          const present = cols.filter((c) => data[c] !== undefined);
          const fields = ['ticket_number', ...present];
          const values = [ticketNo, ...present.map((c) => data[c])];
          const r = execRun(
            `INSERT INTO support_tickets (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`,
            ...values
          );
          const created = queryOne('SELECT * FROM support_tickets WHERE id = ?', r.lastInsertRowid);
          audit('TICKET_MODIFIED', r.lastInsertRowid, ticketNo, 'tickets', { method: 'POST' }, req.actor);
          res.status(201).json(created);
          return;
        }

        const missing = spec.required.filter((c) => data[c] === undefined || data[c] === null || data[c] === '');
        if (missing.length) {
          res.status(400).json({ error: 'Missing: ' + missing.join(', ') });
          return;
        }
        const fields = spec.cols.filter((c) => data[c] !== undefined);
        const r = execRun(
          `INSERT INTO ${spec.table} (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`,
          ...fields.map((f) => data[f])
        );
        const created = queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, r.lastInsertRowid);
        audit(spec.auditAction, r.lastInsertRowid, firstLabel(created), resName, { method: 'POST' }, req.actor);
        res.status(201).json(created);
      } catch (err) {
        handleSqliteError(res, err);
      }
    });

    router.put(`/api/${resName}/:id`, requirePerm(`${spec.family}:edit`), (req: AuthedRequest, res) => {
      try {
        const rid = Number(req.params.id);
        const existingRow = queryOne<Record<string, unknown>>(`SELECT * FROM ${spec.table} WHERE id = ?`, rid);
        if (!existingRow) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        if (resName === 'tickets' && req.body?.status === 'Resolved' && !hasPerm(req.actor!, 'support:resolve')) {
          res.status(403).json({ error: 'Forbidden: requires support:resolve permission to resolve tickets' });
          return;
        }
        if (resName === 'shipments' && req.body?.status !== undefined) {
          const nextShipStatus = String(req.body.status);
          const dispatchStatuses = ['In Transit', 'Out for Delivery', 'Delivered'];
          if (dispatchStatuses.includes(nextShipStatus)) {
            const linkedOrderId = Number(req.body.order_id ?? existingRow.order_id ?? 0);
            if (!linkedOrderId) {
              res.status(400).json({
                error: 'Cannot dispatch a shipment without a linked order and M-Pesa transaction code.',
                dispatchBlocked: true,
              });
              return;
            }
            const clearance = checkOrderDispatchClearance(linkedOrderId);
            if (!clearance.allowed) {
              audit(
                'DISPATCH_BLOCKED_UNPAID',
                linkedOrderId,
                clearance.orderNumber || null,
                'shipments',
                { shipmentId: rid, attemptedStatus: nextShipStatus, reason: clearance.reason },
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
        }
        const fields = spec.cols.filter((c) => req.body && req.body[c] !== undefined);
        if (!fields.length) {
          res.status(400).json({ error: 'Nothing to update' });
          return;
        }
        execRun(
          `UPDATE ${spec.table} SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
          ...fields.map((f) => req.body[f]),
          rid
        );
        if (resName === 'tickets' && req.body?.status !== undefined) {
          const resolvedAt = req.body.status === 'Resolved' ? nowStr() : null;
          execRun('UPDATE support_tickets SET resolved_at = ? WHERE id = ?', resolvedAt, rid);
        }
        const updated = queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, rid);
        audit(spec.auditAction, rid, firstLabel(updated), resName, { method: 'PUT', fields }, req.actor);
        res.json(updated);
      } catch (err) {
        handleSqliteError(res, err);
      }
    });

    if (spec.allowDelete) {
      router.delete(`/api/${resName}/:id`, requirePerm(`${spec.family}:delete`), (req: AuthedRequest, res) => {
        try {
          const rid = Number(req.params.id);
          const r = execRun(`DELETE FROM ${spec.table} WHERE id = ?`, rid);
          if (!r.changes) {
            res.status(404).json({ error: 'Not found' });
            return;
          }
          audit(spec.auditAction, rid, null, resName, { method: 'DELETE' }, req.actor);
          res.status(204).end();
        } catch (err) {
          handleSqliteError(res, err);
        }
      });
    }
  }

  return router;
}
