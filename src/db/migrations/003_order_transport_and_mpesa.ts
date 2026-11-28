import type { DatabaseSync } from 'node:sqlite';

export const ORDER_TRANSPORT_MPESA_MIGRATION_ID = '003_order_transport_and_mpesa';

export interface MombasaAreaTransportRate {
  area: string;
  fee: number;
}

const AREA_RATES: MombasaAreaTransportRate[] = [
  { area: 'Mombasa Island', fee: 150 },
  { area: 'Tudor', fee: 250 },
  { area: 'Nyali', fee: 100 },
  { area: 'Kisauni', fee: 200 },
  { area: 'Bamburi', fee: 250 },
  { area: 'Kiembeni', fee: 350 },
  { area: 'Changamwe', fee: 450 },
  { area: 'Likoni', fee: 450 },
  { area: 'Shimo La Tewa', fee: 450 },
  { area: 'Mtwapa', fee: 500 },
];

export function lookupTransportFeeByArea(area: string | null | undefined): number {
  const clean = String(area || '').trim().toLowerCase();
  if (!clean) return 0;
  const match = AREA_RATES.find((r) => r.area.toLowerCase() === clean);
  return match ? match.fee : 0;
}

export function migrateOrderTransportAndMpesa(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_id TEXT PRIMARY KEY,
      applied_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const orderCols = new Set(
    (db.prepare('PRAGMA table_info(orders)').all() as Array<{ name: string }>).map((c) => c.name)
  );

  if (!orderCols.has('transport_fee')) {
    db.exec('ALTER TABLE orders ADD COLUMN transport_fee REAL');
  }
  if (!orderCols.has('mpesa_transaction_code')) {
    db.exec('ALTER TABLE orders ADD COLUMN mpesa_transaction_code TEXT');
  }
  if (!orderCols.has('mpesa_code_shared_via')) {
    db.exec('ALTER TABLE orders ADD COLUMN mpesa_code_shared_via TEXT');
  }
  if (!orderCols.has('mpesa_code_submitted_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN mpesa_code_submitted_at TEXT');
  }
  if (!orderCols.has('payment_verified_at')) {
    db.exec('ALTER TABLE orders ADD COLUMN payment_verified_at TEXT');
  }
  if (!orderCols.has('payment_verified_by')) {
    db.exec('ALTER TABLE orders ADD COLUMN payment_verified_by TEXT');
  }

  db.exec('CREATE INDEX IF NOT EXISTS idx_orders_mpesa_code ON orders(mpesa_transaction_code)');

  const alreadyApplied = db
    .prepare('SELECT 1 AS x FROM schema_migrations WHERE migration_id = ? LIMIT 1')
    .get(ORDER_TRANSPORT_MPESA_MIGRATION_ID);

  if (!alreadyApplied) {
    // Preserve settled/already-invoiced demo totals on delivered/confirmed orders with existing Paid invoices (transport_fee = 0 if unset),
    // and populate zone transport_fee for pending/approved/new orders.
    const existingOrders = db
      .prepare(
        `SELECT o.id, o.status, o.transport_fee, c.area,
                EXISTS (SELECT 1 FROM invoices i WHERE i.order_id = o.id AND i.status = 'Paid') AS has_paid_invoice
         FROM orders o
         JOIN customers c ON c.id = o.customer_id`
      )
      .all() as Array<{
      id: number;
      status: string;
      transport_fee: number | null;
      area: string | null;
      has_paid_invoice: number;
    }>;

    const updateFee = db.prepare('UPDATE orders SET transport_fee = ? WHERE id = ? AND transport_fee IS NULL');
    for (const row of existingOrders) {
      if (row.transport_fee !== null && row.transport_fee !== undefined) continue;
      const isHistoricalSettled = row.status === 'delivered' || Boolean(row.has_paid_invoice);
      const fee = isHistoricalSettled ? 0 : lookupTransportFeeByArea(row.area);
      updateFee.run(fee, row.id);
    }

    // Backfill mpesa_transaction_code from existing payments rows
    const paidRows = db
      .prepare(
        `SELECT order_id, mpesa_code, paid_at
         FROM payments
         WHERE mpesa_code IS NOT NULL AND TRIM(mpesa_code) != ''
         ORDER BY id DESC`
      )
      .all() as Array<{ order_id: number; mpesa_code: string; paid_at: string }>;

    const backfillMpesa = db.prepare(
      `UPDATE orders
       SET mpesa_transaction_code = COALESCE(mpesa_transaction_code, ?),
           mpesa_code_shared_via = COALESCE(mpesa_code_shared_via, 'staff'),
           mpesa_code_submitted_at = COALESCE(mpesa_code_submitted_at, ?),
           payment_verified_at = COALESCE(payment_verified_at, ?),
           payment_verified_by = COALESCE(payment_verified_by, 'System Backfill')
       WHERE id = ?`
    );
    for (const p of paidRows) {
      backfillMpesa.run(p.mpesa_code.trim().toUpperCase(), p.paid_at, p.paid_at, p.order_id);
    }

    db.prepare(
      `INSERT OR IGNORE INTO schema_migrations (migration_id, applied_at)
       VALUES (?, ?)`
    ).run(ORDER_TRANSPORT_MPESA_MIGRATION_ID, new Date().toISOString());
  }
}
