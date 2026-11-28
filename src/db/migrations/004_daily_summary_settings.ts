import type { DatabaseSync } from 'node:sqlite';

export const DAILY_SUMMARY_MIGRATION_ID = '004_daily_summary_settings';

export interface DailySummarySettingsRow {
  id: number;
  enabled: number;
  send_hour_eat: number;
  send_minute_eat: number;
  recipient_emails: string;
  low_stock_threshold: number;
  include_pdf_attachment: number;
  last_sent_date: string | null;
  last_sent_at: string | null;
  last_status: 'Success' | 'Failed' | null;
  last_error: string | null;
  updated_by: string | null;
  updated_at: string;
}

export const DAILY_SUMMARY_SETTINGS_SQL = `
CREATE TABLE IF NOT EXISTS daily_summary_settings (
  id                     INTEGER PRIMARY KEY CHECK (id = 1),
  enabled                INTEGER NOT NULL DEFAULT 1,
  send_hour_eat          INTEGER NOT NULL DEFAULT 18 CHECK (send_hour_eat >= 0 AND send_hour_eat <= 23),
  send_minute_eat        INTEGER NOT NULL DEFAULT 0 CHECK (send_minute_eat >= 0 AND send_minute_eat <= 59),
  recipient_emails       TEXT NOT NULL DEFAULT 'jkiiru8251@gmail.com,lymboventures0@gmail.com',
  low_stock_threshold    INTEGER NOT NULL DEFAULT 50 CHECK (low_stock_threshold >= 1 AND low_stock_threshold <= 10000),
  include_pdf_attachment INTEGER NOT NULL DEFAULT 1,
  last_sent_date         TEXT,
  last_sent_at           TEXT,
  last_status            TEXT CHECK (last_status IS NULL OR last_status IN ('Success', 'Failed')),
  last_error             TEXT,
  updated_by             TEXT,
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export function migrateCreateDailySummarySettings(db: DatabaseSync, defaultSuperAdminEmail: string): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_id TEXT PRIMARY KEY,
      applied_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  db.exec(DAILY_SUMMARY_SETTINGS_SQL);

  const defaultRecipients = `${defaultSuperAdminEmail},lymboventures0@gmail.com`;
  db.prepare(
    `INSERT OR IGNORE INTO daily_summary_settings (
       id, enabled, send_hour_eat, send_minute_eat, recipient_emails,
       low_stock_threshold, include_pdf_attachment, updated_by, updated_at
     ) VALUES (1, 1, 18, 0, ?, 50, 1, 'System Migration', ?)`
  ).run(defaultRecipients, new Date().toISOString());

  db.prepare(
    `INSERT OR IGNORE INTO schema_migrations (migration_id, applied_at)
     VALUES (?, ?)`
  ).run(DAILY_SUMMARY_MIGRATION_ID, new Date().toISOString());
}
