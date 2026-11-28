import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';

export const EMAIL_SETTINGS_MIGRATION_ID = '002_create_email_settings';
export const DEFAULT_SENDER_EMAIL = 'lymboventures0@gmail.com';
export const DEFAULT_SENDER_NAME = 'Lymbo Ventures';

export interface EmailSettingsRow {
  id: number;
  sender_email: string;
  sender_name: string;
  smtp_host: string;
  smtp_port: number;
  smtp_secure: number;
  smtp_user: string;
  smtp_pass_enc: string | null;
  auth_verified: number;
  last_verified_at: string | null;
  last_verify_error: string | null;
  updated_by: string | null;
  updated_at: string;
}

export interface EmailSettingsPublic {
  senderEmail: string;
  senderName: string;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  smtpUser: string;
  hasPassword: boolean;
  authVerified: boolean;
  lastVerifiedAt: string | null;
  lastVerifyError: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export const EMAIL_SETTINGS_TABLE_SQL = `
CREATE TABLE IF NOT EXISTS email_settings (
  id                INTEGER PRIMARY KEY CHECK (id = 1),
  sender_email      TEXT NOT NULL DEFAULT 'lymboventures0@gmail.com',
  sender_name       TEXT NOT NULL DEFAULT 'Lymbo Ventures',
  smtp_host         TEXT NOT NULL DEFAULT 'smtp.gmail.com',
  smtp_port         INTEGER NOT NULL DEFAULT 465,
  smtp_secure       INTEGER NOT NULL DEFAULT 1,
  smtp_user         TEXT NOT NULL DEFAULT 'lymboventures0@gmail.com',
  smtp_pass_enc     TEXT,
  auth_verified     INTEGER NOT NULL DEFAULT 0,
  last_verified_at  TEXT,
  last_verify_error TEXT,
  updated_by        TEXT,
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

function getOrCreateDbCipherKey(db: DatabaseSync): Buffer {
  const existing = db
    .prepare("SELECT value FROM system_flags WHERE key = 'email_cipher_key'")
    .get() as { value?: string } | undefined;
  let hexKey = existing?.value?.trim();
  if (!hexKey || !/^[0-9a-f]{64}$/i.test(hexKey)) {
    hexKey = crypto.randomBytes(32).toString('hex');
    db.prepare(
      `INSERT INTO system_flags (key, value) VALUES ('email_cipher_key', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`
    ).run(hexKey);
  }
  return Buffer.from(hexKey, 'hex');
}

export function encryptEmailSecret(db: DatabaseSync, plaintext: string): string {
  const key = getOrCreateDbCipherKey(db);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptEmailSecret(db: DatabaseSync, payload: string | null | undefined): string {
  if (!payload || typeof payload !== 'string') return '';
  const parts = payload.split(':');
  if (parts.length !== 3) return '';
  try {
    const [ivHex, tagHex, encHex] = parts;
    const key = getOrCreateDbCipherKey(db);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function migrateCreateEmailSettings(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      migration_id TEXT PRIMARY KEY,
      applied_at   TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  db.exec(EMAIL_SETTINGS_TABLE_SQL);

  const envUser = (process.env.SMTP_USER || DEFAULT_SENDER_EMAIL).trim() || DEFAULT_SENDER_EMAIL;
  const envHost = (process.env.SMTP_HOST || 'smtp.gmail.com').trim() || 'smtp.gmail.com';
  const envPort = Number(process.env.SMTP_PORT || (envHost === 'smtp.gmail.com' ? 465 : 587)) || 465;
  const envSecure = process.env.SMTP_SECURE === 'false' ? 0 : 1;
  const rawEnvPass = (process.env.GMAIL_APP_PASSWORD || process.env.SMTP_PASS || '').trim();

  const existing = db
    .prepare('SELECT id, smtp_pass_enc FROM email_settings WHERE id = 1')
    .get() as { id: number; smtp_pass_enc: string | null } | undefined;

  if (!existing) {
    const encryptedPass = rawEnvPass ? encryptEmailSecret(db, rawEnvPass) : null;
    db.prepare(
      `INSERT INTO email_settings (
         id, sender_email, sender_name, smtp_host, smtp_port, smtp_secure,
         smtp_user, smtp_pass_enc, auth_verified, updated_by, updated_at
       ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, 0, 'System Migration', ?)`
    ).run(
      DEFAULT_SENDER_EMAIL,
      DEFAULT_SENDER_NAME,
      envHost,
      envPort,
      envSecure,
      envUser,
      encryptedPass,
      new Date().toISOString()
    );
  } else if (rawEnvPass) {
    const currentDecrypted = decryptEmailSecret(db, existing.smtp_pass_enc).replace(/\s+/g, '').trim();
    const cleanEnvPass = rawEnvPass.replace(/\s+/g, '').trim();
    if (!currentDecrypted || (process.env.GMAIL_APP_PASSWORD?.trim() && currentDecrypted !== cleanEnvPass)) {
      const encryptedPass = encryptEmailSecret(db, cleanEnvPass);
      db.prepare(
        `UPDATE email_settings
         SET smtp_pass_enc = ?,
             smtp_user = COALESCE(NULLIF(smtp_user, ''), ?),
             updated_at = ?
         WHERE id = 1`
      ).run(encryptedPass, envUser, new Date().toISOString());
    }
  }

  db.prepare(
    `INSERT OR IGNORE INTO schema_migrations (migration_id, applied_at)
     VALUES (?, ?)`
  ).run(EMAIL_SETTINGS_MIGRATION_ID, new Date().toISOString());
}
