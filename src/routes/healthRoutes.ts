import { Router } from 'express';
import { DB_PATH, queryOne } from '../db/lymboSqlite.ts';
import { errorTracker } from '../utils/logger.ts';

export function createHealthRouter(): Router {
  const router = Router();

  const buildHealthPayload = () => {
    let dbHealthy: boolean;
    let journalMode = 'unknown';
    try {
      const ping = queryOne<{ ok: number }>('SELECT 1 AS ok');
      const jm = queryOne<{ journal_mode: string }>('PRAGMA journal_mode');
      dbHealthy = ping?.ok === 1;
      journalMode = jm?.journal_mode || 'unknown';
    } catch {
      dbHealthy = false;
    }

    const mem = process.memoryUsage();
    return {
      status: dbHealthy ? 'ok' : 'degraded',
      service: 'Lymbo Ventures Master Operations API',
      uptimeSeconds: Math.round(process.uptime()),
      database: {
        connected: dbHealthy,
        path: DB_PATH === ':memory:' ? ':memory:' : 'sqlite-file',
        journalMode,
      },
      errors: errorTracker.getSummary(),
      memoryMb: {
        rss: Math.round(mem.rss / (1024 * 1024)),
        heapUsed: Math.round(mem.heapUsed / (1024 * 1024)),
      },
      timestamp: new Date().toISOString(),
    };
  };

  router.get(['/healthz', '/api/health', '/api/health/ready'], (_req, res) => {
    const payload = buildHealthPayload();
    res.status(payload.database.connected ? 200 : 503).json(payload);
  });

  return router;
}
