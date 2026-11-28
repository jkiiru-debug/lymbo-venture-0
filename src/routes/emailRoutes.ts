import fs from 'node:fs';
import path from 'node:path';
import { Router, type RequestHandler, type Response } from 'express';
import {
  audit,
  getEmailSettingsPublic,
  queryAll,
  queryOne,
  saveEmailSettingsConfig,
  type ActorContext,
} from '../db/lymboSqlite.ts';
import {
  getEmailTransportStatus,
  verifySmtpConnection,
  WEBSITE_SENDER_EMAIL,
} from '../services/emailService.ts';
import { emailSettingsUpdateSchema, validateBody } from '../validation/schemas.ts';

export interface EmailRouteDeps {
  rootDir: string;
  requirePerm: (perm: string) => RequestHandler;
  requireSuperAdmin: RequestHandler;
  handleSqliteError: (res: Response, err: unknown) => void;
}

interface ReqWithActor {
  actor?: ActorContext;
  body?: any;
  query?: any;
}

function updateLocalDotEnvFile(rootDir: string, updates: Record<string, string>): void {
  const envPath = path.resolve(rootDir, '.env');
  let lines: string[] = [];
  if (fs.existsSync(envPath)) {
    lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  }
  const remaining = new Map(Object.entries(updates));
  const nextLines = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return line;
    const eqIdx = line.indexOf('=');
    if (eqIdx === -1) return line;
    const key = line.slice(0, eqIdx).trim();
    if (remaining.has(key)) {
      const val = remaining.get(key)!;
      remaining.delete(key);
      return `${key}="${val.replace(/"/g, '\\"')}"`;
    }
    return line;
  });
  for (const [key, val] of remaining.entries()) {
    nextLines.push(`${key}="${val.replace(/"/g, '\\"')}"`);
  }
  fs.writeFileSync(envPath, `${nextLines.join('\n').replace(/\n+$/, '')}\n`, 'utf8');
}

export function createEmailRouter(deps: EmailRouteDeps): Router {
  const router = Router();
  const { rootDir, requirePerm, requireSuperAdmin, handleSqliteError } = deps;

  router.get('/api/email-outbox', requireSuperAdmin, (_req, res) => {
    try {
      const rows = queryAll<Record<string, any>>('SELECT * FROM email_outbox ORDER BY id DESC LIMIT 200');
      res.json(
        rows.map((r) => {
          let metadata: Record<string, unknown> | null;
          try {
            metadata = r.metadata_json ? JSON.parse(String(r.metadata_json)) : null;
          } catch {
            metadata = null;
          }
          return { ...r, metadata };
        })
      );
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/email-audit-log', requirePerm('orders:read'), (req, res) => {
    try {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const searchQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const rawLimit = Number(req.query.limit || 200);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 200;

      const where: string[] = [];
      const params: any[] = [];
      if (statusFilter && ['sent', 'duplicate_blocked', 'failed'].includes(statusFilter)) {
        where.push('eal.status = ?');
        params.push(statusFilter);
      }
      if (searchQ) {
        const like = `%${searchQ}%`;
        where.push(
          '(eal.order_number LIKE ? OR eal.recipient_email LIKE ? OR eal.account_number LIKE ? OR eal.reason LIKE ?)'
        );
        params.push(like, like, like, like);
      }

      const logs = queryAll<Record<string, any>>(
        `SELECT eal.*, eo.body AS message_body
         FROM email_audit_logs eal
         LEFT JOIN email_outbox eo ON eo.id = eal.outbox_email_id
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
         ORDER BY eal.id DESC
         LIMIT ?`,
        ...params,
        limit
      );

      const summaryRow = queryOne<{
        total: number;
        sent_count: number;
        duplicate_blocked_count: number;
        failed_count: number;
      }>(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN status = 'sent' THEN 1 ELSE 0 END), 0) AS sent_count,
           COALESCE(SUM(CASE WHEN status = 'duplicate_blocked' THEN 1 ELSE 0 END), 0) AS duplicate_blocked_count,
           COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed_count
         FROM email_audit_logs`
      );

      res.json({
        readOnly: true,
        logs,
        summary: {
          total: Number(summaryRow?.total || 0),
          sentCount: Number(summaryRow?.sent_count || 0),
          duplicateBlockedCount: Number(summaryRow?.duplicate_blocked_count || 0),
          failedCount: Number(summaryRow?.failed_count || 0),
        },
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/email-logs', requirePerm('orders:read'), (req, res) => {
    try {
      const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
      const searchQ = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const rawLimit = Number(req.query.limit || 200);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 500) : 200;

      const where: string[] = [];
      const params: unknown[] = [];
      if (statusFilter === 'Success' || statusFilter === 'Failed') {
        where.push('el.status = ?');
        params.push(statusFilter);
      }
      if (searchQ) {
        const like = `%${searchQ}%`;
        where.push(
          "(o.order_number LIKE ? OR CAST(el.order_id AS TEXT) LIKE ? OR el.recipient_email LIKE ? OR COALESCE(el.error_message, '') LIKE ?)"
        );
        params.push(like, like, like, like);
      }

      const logs = queryAll<{
        id: number;
        order_id: number | null;
        order_number: string | null;
        recipient_email: string;
        status: 'Success' | 'Failed';
        error_message: string | null;
        sent_at: string;
        email_type: string;
      }>(
        `SELECT el.id, el.order_id, o.order_number, el.recipient_email, el.status, el.error_message, el.sent_at, el.email_type
         FROM email_logs el
         LEFT JOIN orders o ON o.id = el.order_id
         ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
         ORDER BY el.sent_at DESC, el.id DESC
         LIMIT ?`,
        ...params,
        limit
      );

      const summaryRow = queryOne<{
        total: number;
        success_count: number;
        failed_count: number;
      }>(
        `SELECT
           COUNT(*) AS total,
           COALESCE(SUM(CASE WHEN status = 'Success' THEN 1 ELSE 0 END), 0) AS success_count,
           COALESCE(SUM(CASE WHEN status = 'Failed' THEN 1 ELSE 0 END), 0) AS failed_count
         FROM email_logs`
      );

      res.json({
        logs,
        summary: {
          total: Number(summaryRow?.total || 0),
          successCount: Number(summaryRow?.success_count || 0),
          failedCount: Number(summaryRow?.failed_count || 0),
        },
        transport: getEmailTransportStatus(),
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/email-settings', requirePerm('orders:read'), (_req, res) => {
    try {
      res.json({
        settings: getEmailSettingsPublic(),
        transport: getEmailTransportStatus(),
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post(
    '/api/email-settings',
    requirePerm('orders:edit'),
    validateBody(emailSettingsUpdateSchema),
    async (req, res) => {
      const authedReq = req as ReqWithActor;
      try {
        const rawAppPass =
          typeof req.body?.appPassword === 'string'
            ? req.body.appPassword
            : typeof req.body?.smtpPass === 'string'
              ? req.body.smtpPass
              : '';
        const cleanPass = rawAppPass.replace(/\s+/g, '').trim();
        if (!cleanPass) {
          res.status(400).json({ error: 'Please provide the SMTP / Google App Password.' });
          return;
        }

        const smtpUser =
          typeof req.body?.smtpUser === 'string' && req.body.smtpUser.trim()
            ? req.body.smtpUser.trim()
            : WEBSITE_SENDER_EMAIL;

        const actorName = authedReq.actor?.name || authedReq.actor?.email || 'Admin';
        saveEmailSettingsConfig({
          smtpUser,
          smtpPass: cleanPass,
          smtpHost: 'smtp.gmail.com',
          smtpPort: 465,
          smtpSecure: true,
          updatedBy: actorName,
        });

        process.env.SMTP_HOST = 'smtp.gmail.com';
        process.env.SMTP_PORT = '465';
        process.env.SMTP_SECURE = 'true';
        process.env.SMTP_USER = smtpUser;
        process.env.GMAIL_APP_PASSWORD = cleanPass;
        process.env.SMTP_PASS = cleanPass;

        updateLocalDotEnvFile(rootDir, {
          SMTP_HOST: 'smtp.gmail.com',
          SMTP_PORT: '465',
          SMTP_SECURE: 'true',
          SMTP_USER: smtpUser,
          GMAIL_APP_PASSWORD: cleanPass,
          SMTP_PASS: cleanPass,
          EMAIL_FROM: `Lymbo Ventures <${WEBSITE_SENDER_EMAIL}>`,
        });

        const verification = await verifySmtpConnection();
        audit(
          verification.ok ? 'EMAIL_SETTINGS_VERIFIED' : 'EMAIL_SETTINGS_VERIFY_FAILED',
          1,
          smtpUser,
          'email_settings',
          {
            smtpUser,
            ok: verification.ok,
            requiresAppPassword: verification.requiresAppPassword,
            errorMessage: verification.errorMessage,
          },
          authedReq.actor
        );

        res.json({
          ok: verification.ok,
          verification,
          settings: getEmailSettingsPublic(),
          transport: getEmailTransportStatus(),
        });
      } catch (err) {
        handleSqliteError(res, err);
      }
    }
  );

  router.post('/api/email-settings/verify', requirePerm('orders:edit'), async (req, res) => {
    const authedReq = req as ReqWithActor;
    try {
      const verification = await verifySmtpConnection();
      audit(
        verification.ok ? 'EMAIL_SETTINGS_VERIFIED' : 'EMAIL_SETTINGS_VERIFY_FAILED',
        1,
        verification.user,
        'email_settings',
        {
          ok: verification.ok,
          requiresAppPassword: verification.requiresAppPassword,
          errorMessage: verification.errorMessage,
        },
        authedReq.actor
      );
      res.json({
        ok: verification.ok,
        verification,
        settings: getEmailSettingsPublic(),
        transport: getEmailTransportStatus(),
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  return router;
}
