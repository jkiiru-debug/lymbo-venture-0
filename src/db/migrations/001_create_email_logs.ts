import type { DatabaseSync } from 'node:sqlite';

export const EMAIL_LOGS_MIGRATION_ID = '001_create_email_logs';

export type EmailLogStatus = 'Success' | 'Failed';

export interface EmailLogTableRow {
  id: number;
  order_id: number | null;
  recipient_email: string;
  status: EmailLogStatus;
  error_message: string | null;
  sent_at: string;
  email_type: string;
}

export interface NewEmailLogRow {
  order_id?: number | null;
  recipient_email: string;
  status: EmailLogStatus;
  error_message?: string | null;
  sent_at?: string;
  email_type?: string;
}

export const EMAIL_LOGS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS email_logs (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id        INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  recipient_email TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('Success', 'Failed')),
  error_message   TEXT,
  sent_at         TEXT NOT NULL,
  email_type      TEXT NOT NULL DEFAULT 'paybill_confirmation'
);
CREATE INDEX IF NOT EXISTS idx_email_logs_sent_at ON email_logs(sent_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_email_logs_order ON email_logs(order_id, id DESC);
`;

const SCHEMA_MIGRATIONS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  migration_id TEXT PRIMARY KEY,
  applied_at   TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

/**
 * Migration 001: Creates the `email_logs` table + descending timestamp index
 * for the node:sqlite layer and backfills any unlogged approval outbox entries once.
 */
export function migrateCreateEmailLogs(db: DatabaseSync): void {
  db.exec(SCHEMA_MIGRATIONS_TABLE_SQL);
  db.exec(EMAIL_LOGS_TABLE_SQL);

  // Idempotent backfill for previously dispatched approval confirmation emails
  const unloggedOutbox = db
    .prepare(
      `SELECT eo.order_id, eo.to_email, eo.sent_at
       FROM email_outbox eo
       WHERE eo.type = 'order_approval_payment'
         AND eo.order_id IS NOT NULL
         AND NOT EXISTS (
           SELECT 1 FROM email_logs el WHERE el.order_id = eo.order_id
         )`
    )
    .all() as Array<{ order_id: number; to_email: string; sent_at: string }>;

  if (unloggedOutbox.length > 0) {
    const insertBackfill = db.prepare(
      `INSERT INTO email_logs (order_id, recipient_email, status, error_message, sent_at, email_type)
       VALUES (?, ?, 'Success', NULL, ?, 'paybill_confirmation')`
    );
    for (const row of unloggedOutbox) {
      const isoStamp = row.sent_at
        ? new Date(row.sent_at.includes('T') ? row.sent_at : `${row.sent_at.replace(' ', 'T')}Z`).toISOString()
        : new Date().toISOString();
      insertBackfill.run(row.order_id, row.to_email, isoStamp);
    }
  }

  db.prepare(
    `INSERT OR IGNORE INTO schema_migrations (migration_id, applied_at)
     VALUES (?, ?)`
  ).run(EMAIL_LOGS_MIGRATION_ID, new Date().toISOString());
}
