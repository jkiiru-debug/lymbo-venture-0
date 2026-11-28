import fs from 'node:fs';
import path from 'node:path';
import { Router, type RequestHandler, type Response } from 'express';
import {
  BACKUP_DIR,
  STAFF_PUBLIC_COLS,
  audit,
  execRun,
  nowStr,
  queryAll,
  queryOne,
  sha256Hex,
  todayStr,
  type ActorContext,
} from '../db/lymboSqlite.ts';
import { buildCsvRow } from '../utils/csv.ts';

export interface AuditBackupRouteDeps {
  requireSuperAdmin: RequestHandler;
  handleSqliteError: (res: Response, err: unknown) => void;
}

interface ReqWithActor {
  actor?: ActorContext;
}

const SNAPSHOT_TABLES = [
  'role_permissions',
  'permission_overrides',
  'audit_logs',
  'products',
  'prices',
  'customers',
  'lpos',
  'lpo_allocations',
  'orders',
  'order_items',
  'shipments',
  'deliveries',
  'payments',
  'invoices',
  'support_tickets',
  'suppliers',
  'stock_movements',
  'expenses',
];

function queryAuditRows(query: any, limit: number) {
  const where: string[] = [];
  const params: any[] = [];
  for (const col of ['action', 'actor_id', 'resource', 'target_id']) {
    if (typeof query[col] === 'string' && query[col]) {
      where.push(`${col} = ?`);
      params.push(query[col]);
    }
  }
  if (typeof query.category === 'string' && query.category && query.category !== 'all') {
    const cat = query.category.toLowerCase();
    if (cat === 'orders') {
      where.push(
        "(resource IN ('orders', 'invoices', 'payments', 'shipments', 'deliveries') OR action LIKE 'ORDER_%' OR action = 'CLIENT_MPESA_CODE_SHARED')"
      );
    } else if (cat === 'stock') {
      where.push(
        "(resource IN ('stock', 'pricing', 'products') OR action IN ('STOCK_CHANGED', 'PRICING_UPDATED', 'LOW_STOCK_ALERT_TRIGGERED'))"
      );
    } else if (cat === 'auth') {
      where.push(
        "(resource IN ('auth', 'staff') OR action LIKE 'AUTH_%' OR action IN ('CUSTOMER_LOGIN', 'STAFF_REGISTERED', 'STAFF_APPROVED', 'STAFF_REJECTED', 'ROLE_UPDATED', 'STATUS_CHANGED', 'PASSWORD_RESET_COMPLETED'))"
      );
    } else if (cat === 'security') {
      where.push("action LIKE 'SECURITY_ALERT_%'");
    }
  }
  if (typeof query.search === 'string' && query.search.trim()) {
    const pattern = `%${query.search.trim()}%`;
    where.push(
      "(LOWER(COALESCE(action, '')) LIKE LOWER(?) OR LOWER(COALESCE(actor_name, '')) LIKE LOWER(?) OR LOWER(COALESCE(target_name, '')) LIKE LOWER(?) OR LOWER(COALESCE(resource, '')) LIKE LOWER(?) OR LOWER(COALESCE(details, '')) LIKE LOWER(?))"
    );
    params.push(pattern, pattern, pattern, pattern, pattern);
  }
  if (typeof query.since === 'string' && query.since) {
    where.push('logged_at >= ?');
    params.push(query.since);
  }
  const sortOrder = String(query.sort || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';
  const sql = `SELECT * FROM audit_logs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id ${sortOrder} LIMIT ?`;
  return queryAll(sql, ...params, limit).map((r: any) => ({
    ...r,
    details: r.details ? JSON.parse(r.details) : null,
  }));
}

function formatBackupRow(row: any) {
  if (!row) return null;
  return {
    ...row,
    record_counts: row.record_counts ? JSON.parse(row.record_counts) : null,
  };
}

export function createDatabaseSnapshotBackup(
  triggeredBy = 'Automated Scheduler',
  actor?: ActorContext
) {
  const data: Record<string, unknown[]> = {
    staff: queryAll(`SELECT ${STAFF_PUBLIC_COLS} FROM staff`),
  };
  for (const table of SNAPSHOT_TABLES) {
    data[table] = queryAll(`SELECT * FROM ${table}`);
  }
  const counts: Record<string, number> = {};
  for (const [k, arr] of Object.entries(data)) {
    counts[k] = arr.length;
  }
  const text = JSON.stringify(
    {
      version: 'lymbo-master-1',
      createdAt: nowStr(),
      createdBy: triggeredBy,
      data,
    },
    null,
    2
  );
  const filename = `lymbo-snapshot-${Date.now()}.json`;
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  fs.writeFileSync(path.join(BACKUP_DIR, filename), text, 'utf8');

  const checksum = sha256Hex(Buffer.from(text, 'utf8'));
  const sizeBytes = Buffer.byteLength(text, 'utf8');
  const r = execRun(
    'INSERT INTO backups (filename, created_by, size_bytes, checksum, record_counts) VALUES (?, ?, ?, ?, ?)',
    filename,
    triggeredBy,
    sizeBytes,
    checksum,
    JSON.stringify(counts)
  );
  audit('BACKUP_CREATED', r.lastInsertRowid, filename, 'backups', { records: counts, triggeredBy }, actor);
  return formatBackupRow(queryOne('SELECT * FROM backups WHERE id = ?', r.lastInsertRowid));
}

export function startAutomatedBackupScheduler(): ReturnType<typeof setInterval> | null {
  if (process.env.VITEST === 'true') return null;

  const ensureRecentSnapshot = () => {
    try {
      const latest = queryOne<{ created_at: string }>(
        'SELECT created_at FROM backups ORDER BY id DESC LIMIT 1'
      );
      const lastMs = latest?.created_at ? Date.parse(`${latest.created_at.replace(' ', 'T')}Z`) : 0;
      const ageMs = Date.now() - (Number.isFinite(lastMs) ? lastMs : 0);
      const ONE_DAY_MS = 24 * 60 * 60 * 1000;
      if (!latest || ageMs >= ONE_DAY_MS) {
        createDatabaseSnapshotBackup('Automated Daily Scheduler', {
          id: null,
          name: 'Automated Backup Scheduler',
          role: 'system',
        });
      }
    } catch (err) {
      console.error('[BACKUP_SCHEDULER_ERROR]', err instanceof Error ? err.message : String(err));
    }
  };

  setTimeout(ensureRecentSnapshot, 5000).unref();
  const timer = setInterval(ensureRecentSnapshot, 60 * 60 * 1000);
  timer.unref();
  return timer;
}

export function createAuditAndBackupRouter(deps: AuditBackupRouteDeps): Router {
  const router = Router();
  const { requireSuperAdmin, handleSqliteError } = deps;

  router.get('/api/audit-logs', requireSuperAdmin, (req, res) => {
    try {
      const rawLimit = Number(req.query.limit || 150);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 1000) : 150;
      res.json(queryAuditRows(req.query, limit));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/audit-logs/export', requireSuperAdmin, (req, res) => {
    const authedReq = req as ReqWithActor;
    try {
      const rowsOut = queryAuditRows(req.query, 100_000);
      audit('REPORT_EXPORTED', null, 'audit-logs', 'audit', { rows: rowsOut.length }, authedReq.actor);
      if (String(req.query.format || '').toLowerCase() === 'csv') {
        const lines = [
          buildCsvRow(['ID', 'Logged At (UTC)', 'Actor', 'Role', 'Action', 'Resource', 'Target', 'Details']),
          ...rowsOut.map((r: any) =>
            buildCsvRow([
              r.id,
              r.logged_at,
              r.actor_name || 'System',
              r.actor_role || '',
              r.action,
              r.resource || '',
              r.target_name || r.target_id || '',
              r.details ? JSON.stringify(r.details) : '',
            ])
          ),
        ];
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="lymbo-audit-trail-${todayStr()}.csv"`);
        res.status(200).send(lines.join('\r\n'));
        return;
      }
      res.json(rowsOut);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/backups', requireSuperAdmin, (_req, res) => {
    try {
      const list = queryAll('SELECT * FROM backups ORDER BY id DESC').map(formatBackupRow);
      res.json(list);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/backups', requireSuperAdmin, (req, res) => {
    const authedReq = req as ReqWithActor;
    try {
      const snapshot = createDatabaseSnapshotBackup(authedReq.actor!.name, authedReq.actor);
      res.status(201).json(snapshot);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.post('/api/cron/backup', (req, res, next) => {
    const cronSecret = String(process.env.CRON_SECRET || '').trim();
    const authHeader = String(req.headers.authorization || '').trim();
    if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
      try {
        const snapshot = createDatabaseSnapshotBackup('Cron Backup Trigger', {
          id: null,
          name: 'Scheduled Cron',
          role: 'system',
        });
        res.status(201).json(snapshot);
      } catch (err) {
        handleSqliteError(res, err);
      }
      return;
    }
    requireSuperAdmin(req, res, () => {
      const authedReq = req as ReqWithActor;
      try {
        const snapshot = createDatabaseSnapshotBackup(authedReq.actor?.name || 'Admin Cron', authedReq.actor);
        res.status(201).json(snapshot);
      } catch (err) {
        handleSqliteError(res, err);
      }
    });
    void next;
  });

  router.get('/api/backups/:id/download', requireSuperAdmin, (req, res) => {
    const authedReq = req as ReqWithActor;
    try {
      const bid = Number(req.params.id);
      const row = formatBackupRow(queryOne('SELECT * FROM backups WHERE id = ?', bid));
      if (!row) {
        res.status(404).json({ error: 'Backup not found' });
        return;
      }
      const baseDir = path.resolve(BACKUP_DIR);
      const filePath = path.resolve(baseDir, path.basename(String(row.filename || '')));
      if (!filePath.startsWith(baseDir + path.sep) || !fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Backup file missing from server storage' });
        return;
      }
      const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      audit('BACKUP_DOWNLOADED', bid, row.filename, 'backups', null, authedReq.actor);
      res.json(content);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  return router;
}
