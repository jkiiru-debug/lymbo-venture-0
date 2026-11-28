import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import { initializeSuperAdminDatabase } from './src/config/superAdminInit.ts';
import { closeDb, todayStr } from './src/db/lymboSqlite.ts';
import { getEmailTransportStatus, verifySmtpConnection } from './src/services/emailService.ts';
import { startDailySummaryScheduler } from './src/services/dailySummaryService.ts';
import { createHealthRouter } from './src/routes/healthRoutes.ts';
import { createPublicRouter } from './src/routes/publicRoutes.ts';
import { createAuthRouter } from './src/routes/authRoutes.ts';
import { createStaffRouter } from './src/routes/staffRoutes.ts';
import { createEmailRouter } from './src/routes/emailRoutes.ts';
import { createAdminContentRouter } from './src/routes/adminContentRoutes.ts';
import { createCrudRouter } from './src/routes/crudRoutes.ts';
import { createOrdersRouter } from './src/routes/ordersRoutes.ts';
import { createPaymentsRouter } from './src/routes/paymentsRoutes.ts';
import { createAnalyticsAndReportRouter } from './src/routes/analyticsAndReportRoutes.ts';
import { createAuditAndBackupRouter, startAutomatedBackupScheduler } from './src/routes/auditAndBackupRoutes.ts';
import {
  CUSTOMER_SESSION_COOKIE,
  SESSION_COOKIE,
  handleSqliteError,
  requireAnyPerm,
  requirePerm,
  requireSuperAdmin,
  resolveSessionSecret,
} from './src/routes/routeContext.ts';
import { errorTracker, logger, requestLoggerMiddleware } from './src/utils/logger.ts';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize SQLite master database and enforce locked Super-Admin policy on boot
initializeSuperAdminDatabase({ enforceLockedCredentials: true });

const app = express();
app.set('trust proxy', 1);

function parsePort(): number {
  const portEqArg = process.argv.find((a) => a.startsWith('--port='));
  if (portEqArg) {
    const val = parseInt(portEqArg.split('=')[1], 10);
    if (!isNaN(val) && val > 0 && val !== 8080) return val;
  }
  const portArgIdx = process.argv.indexOf('--port');
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const val = parseInt(process.argv[portArgIdx + 1], 10);
    if (!isNaN(val) && val > 0 && val !== 8080) return val;
  }
  for (const arg of process.argv.slice(2)) {
    const val = parseInt(arg, 10);
    if (!isNaN(val) && val > 0 && val !== 8080) return val;
  }
  for (const envPort of [process.env.APP_PORT, process.env.PORT]) {
    if (envPort) {
      const val = parseInt(envPort, 10);
      if (!isNaN(val) && val > 0 && val !== 8080) return val;
    }
  }
  return 3000;
}

function parseHost(): string {
  const hostEqArg = process.argv.find((a) => a.startsWith('--host='));
  if (hostEqArg) {
    const val = hostEqArg.split('=')[1]?.trim();
    if (val) return val;
  }
  const hostArgIdx = process.argv.indexOf('--host');
  if (hostArgIdx !== -1 && process.argv[hostArgIdx + 1]) {
    const val = process.argv[hostArgIdx + 1].trim();
    if (val) return val;
  }
  return '0.0.0.0';
}

const PORT = parsePort();
const HOST = parseHost();

const SENSITIVE_PATH_RE =
  /^\/(?:\.env|\.git|\.gmp_cache|data\/|backups\/|src\/(?:db|config|auth)\/|server\.ts$|package\.json$|tsconfig\.json$|walkthrough\.md$)|(?:\.sqlite\d*|\.db(?:-(?:wal|shm))?)$/i;

const NO_STORE_API_PREFIXES = [
  '/api/auth',
  '/api/admin',
  '/api/staff',
  '/api/audit',
  '/api/backups',
  '/api/email-',
  '/api/customer',
  '/api/orders',
  '/api/accounts',
  '/api/payments',
  '/api/invoices',
  '/api/deliveries',
  '/api/shipments',
  '/api/stock',
  '/api/reports',
];

function isAllowedCorsOrigin(req: Request, originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    const parsedOrigin = new URL(originHeader);
    const originHost = parsedOrigin.host.toLowerCase();
    const requestHosts = [
      String(req.headers['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase(),
      String(req.headers.host || '').trim().toLowerCase(),
    ].filter(Boolean);

    if (requestHosts.includes(originHost)) {
      return true;
    }

    const configuredOrigins = [process.env.APP_URL, ...(process.env.ALLOWED_ORIGINS || '').split(',')]
      .map((u) => (u || '').trim())
      .filter(Boolean);

    for (const allowed of configuredOrigins) {
      try {
        const parsedAllowed = new URL(allowed);
        if (parsedAllowed.origin.toLowerCase() === parsedOrigin.origin.toLowerCase()) {
          return true;
        }
      } catch {
        // ignore invalid configured URL
      }
    }

    if (
      process.env.NODE_ENV !== 'production' &&
      (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1')
    ) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

const sessionSecret = resolveSessionSecret();
app.use(cookieParser(sessionSecret));
app.use(express.json({ limit: '10mb' }));
app.use(requestLoggerMiddleware);

// Block direct HTTP access to workspace configuration, database files, or backend modules
app.use((req, res, next) => {
  const decodedPath = (() => {
    try {
      return decodeURIComponent(req.path || '');
    } catch {
      return req.path || '';
    }
  })();
  if (SENSITIVE_PATH_RE.test(decodedPath)) {
    res.status(403).json({ error: 'Access to restricted server resource denied.' });
    return;
  }
  next();
});

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://maps.googleapis.com https://maps.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://images.unsplash.com",
      "connect-src 'self' https://maps.googleapis.com https://places.googleapis.com https://routes.googleapis.com",
      "frame-ancestors 'self' https://aistudio.google.com https://*.google.com https://*.googleusercontent.com",
      "object-src 'none'",
      "base-uri 'self'",
    ].join('; ')
  );

  if (req.path.startsWith('/api/')) {
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  }
  if (NO_STORE_API_PREFIXES.some((prefix) => req.path.startsWith(prefix))) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
  }

  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  if (origin && isAllowedCorsOrigin(req, origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, x-api-key, x-customer-token, X-Requested-With'
  );
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  // CSRF check for cookie-authenticated state-changing API routes
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method.toUpperCase());
  const hasSessionCookie = Boolean(req.cookies?.[SESSION_COOKIE] || req.cookies?.[CUSTOMER_SESSION_COOKIE]);
  const hasExplicitToken = Boolean(req.headers.authorization || req.headers['x-api-key'] || req.headers['x-customer-token']);
  if (req.path.startsWith('/api/') && isMutating && hasSessionCookie && !hasExplicitToken) {
    const refererHeader = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;
    const refererOrigin = (() => {
      if (!refererHeader) return undefined;
      try {
        return new URL(refererHeader).origin;
      } catch {
        return undefined;
      }
    })();
    const customXhr = String(req.headers['x-requested-with'] || '').toLowerCase() === 'xmlhttprequest';
    const originAllowed = origin ? isAllowedCorsOrigin(req, origin) : refererOrigin ? isAllowedCorsOrigin(req, refererOrigin) : customXhr;
    if (!originAllowed) {
      res.status(403).json({ error: 'Cross-origin state-changing request rejected by CSRF guard.' });
      return;
    }
  }

  next();
});

// ============================================================================
// MODULAR API ROUTERS
// ============================================================================
app.use(createHealthRouter());
app.use(createPublicRouter());
app.use(createAuthRouter());
app.use(createStaffRouter());
app.use(
  createEmailRouter({
    rootDir: __dirname,
    requirePerm,
    requireSuperAdmin,
    handleSqliteError,
  })
);
app.use(createAdminContentRouter());
app.use(createCrudRouter());
app.use(createOrdersRouter());
app.use(createPaymentsRouter());
app.use(
  createAnalyticsAndReportRouter({
    requirePerm,
    requireAnyPerm,
    requireSuperAdmin,
    handleSqliteError,
  })
);
app.use(
  createAuditAndBackupRouter({
    requireSuperAdmin,
    handleSqliteError,
  })
);

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING (SPA)
// ============================================================================
async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const isHmrDisabled = process.env.DISABLE_HMR !== 'false';
    const httpServer = http.createServer(app);

    const vitePromise = import('vite').then(({ createServer }) =>
      createServer({
        server: {
          middlewareMode: true,
          host: HOST,
          port: PORT,
          hmr: isHmrDisabled ? false : { overlay: true },
          ws: isHmrDisabled
            ? false
            : {
                server: httpServer,
                host: HOST,
              },
          watch: isHmrDisabled
            ? null
            : {
                ignored: ['**/data/**', '**/node_modules/**', '**/.git/**'],
              },
        },
        appType: 'spa',
      })
    );

    app.use(async (req, res, next) => {
      try {
        const vite = await vitePromise;
        vite.middlewares(req, res, next);
      } catch (err) {
        next(err);
      }
    });

    httpServer.on('error', (err: NodeJS.ErrnoException) => {
      console.error(`HTTP server error on ${HOST}:${PORT}:`, err.message);
      process.exit(1);
    });

    httpServer.listen(PORT, HOST, () => {
      logger.info('Lymbo Ventures server started', {
        host: HOST,
        port: PORT,
        today: todayStr(),
        mode: 'development',
      });
      const emailStatus = getEmailTransportStatus();
      if (!emailStatus.configured) {
        logger.warn('Outbound email transport is unconfigured; real email delivery will fail unless configured', {
          missingRequirements: emailStatus.missingRequirements,
        });
      }
      void verifySmtpConnection().catch(() => {});
      startDailySummaryScheduler();
      startAutomatedBackupScheduler();
    });

    const vite = await vitePromise;

    const shutdown = async () => {
      try {
        await vite.close();
      } catch {
        // ignore
      }
      closeDb();
      httpServer.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 1500).unref();
    };
    process.once('SIGTERM', () => void shutdown());
    process.once('SIGINT', () => void shutdown());
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.resolve(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
        return;
      }
      res.status(404).json({ error: 'Frontend build artifacts missing (run npm run build).' });
    });

    const httpServer = app.listen(PORT, HOST, () => {
      logger.info('Lymbo Ventures server started', {
        host: HOST,
        port: PORT,
        today: todayStr(),
        mode: 'production',
      });
      const emailStatus = getEmailTransportStatus();
      if (!emailStatus.configured) {
        logger.error('CRITICAL: Outbound email transport is unconfigured in production; confirmation and daily summary emails will fail loudly', {
          missingRequirements: emailStatus.missingRequirements,
        });
      }
      void verifySmtpConnection().catch(() => {});
      startDailySummaryScheduler();
      startAutomatedBackupScheduler();
    });
    httpServer.on('error', (err: NodeJS.ErrnoException) => {
      errorTracker.captureException(err, { statusCode: 500 });
      process.exit(1);
    });
  }
}

app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
  errorTracker.captureException(err, { path: req.path, method: req.method, statusCode: 500 });
  if (res.headersSent) return;
  res.status(500).json({ error: 'Internal server error' });
});

export { app, startServer };

if (process.env.VITEST !== 'true') {
  startServer().catch((err) => {
    errorTracker.captureException(err, { statusCode: 500 });
    process.exit(1);
  });
}
