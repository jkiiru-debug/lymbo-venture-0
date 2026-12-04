import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import { closeDb, getDb } from './src/server/db/database.ts';
import { createApiRouter } from './src/server/routes/apiRouter.ts';
import { seedInitialProjectsIfEmpty } from './src/server/services/authService.ts';

dotenv.config({ quiet: true });

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  getDb();
  seedInitialProjectsIfEmpty();

  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '4mb' }));

  // Block direct HTTP access to local config, db files, or backend sources
  const sensitivePathRe =
    /^\/(?:\.env|\.git|data\/|exports\/|src\/server\/|server\.ts$|package\.json$|tsconfig\.json$)|(?:\.sqlite\d*|\.db(?:-(?:wal|shm|journal))?)$/i;
  app.use((req, res, next) => {
    let decoded = req.path || '';
    try {
      decoded = decodeURIComponent(decoded);
    } catch {
      // keep raw
    }
    if (sensitivePathRe.test(decoded)) {
      res.status(403).json({ error: 'Access to restricted server resource denied.' });
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(createApiRouter());
  return app;
}

async function startServer(): Promise<void> {
  const app = createApp();
  const port = Number(process.env.PORT || 3000) || 3000;
  const host = '0.0.0.0';

  if (process.env.NODE_ENV !== 'production') {
    const isHmrDisabled = process.env.DISABLE_HMR !== 'false';
    const httpServer = http.createServer(app);
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        host,
        port,
        hmr: isHmrDisabled ? false : { overlay: true },
        ws: isHmrDisabled ? false : { server: httpServer, host },
        watch: isHmrDisabled
          ? null
          : { ignored: ['**/data/**', '**/node_modules/**', '**/.git/**', '**/exports/**'] },
      },
      appType: 'spa',
    });

    app.use((req, res, next) => {
      vite.middlewares(req, res, next);
    });

    app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
      console.error('Server error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Internal server error' });
      }
    });

    httpServer.listen(port, host, () => {
      console.log(`Kinetix Engineering Studio running in dev mode at http://${host}:${port}`);
    });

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

    app.listen(port, host, () => {
      console.log(`Kinetix Engineering Studio running in production mode at http://${host}:${port}`);
    });
  }
}

if (process.env.VITEST !== 'true') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
