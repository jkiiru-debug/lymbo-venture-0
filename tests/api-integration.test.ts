import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lymbo-api-test-'));
const tempDbPath = path.join(tempDir, 'api-test.db');

process.env.VITEST = 'true';
process.env.NODE_ENV = 'test';
process.env.LYMBO_DB = tempDbPath;
process.env.LYMBO_DEMO = '1';
process.env.LYMBO_BACKUP_DIR = path.join(tempDir, 'backups');
process.env.LYMBO_ADMIN_PASSWORD = 'VitestApiAdmin#2026';
process.env.SESSION_SECRET = 'vitest-session-secret-key';

describe('Express API Integration Tests', () => {
  let server: http.Server;
  let baseUrl = '';
  let closeDbFn: (() => void) | undefined;

  beforeAll(async () => {
    const serverMod = await import('../server.ts');
    const sqliteMod = await import('../src/db/lymboSqlite.ts');
    closeDbFn = sqliteMod.closeDb;

    await new Promise<void>((resolve) => {
      server = serverMod.app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    try {
      closeDbFn?.();
    } catch {
      // ignore
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('responds 200 OK with live DB status on /healthz and /api/health', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    expect(res.headers.get('x-request-id')).toBeTruthy();
    const data = (await res.json()) as any;
    expect(data.status).toBe('ok');
    expect(data.database?.connected).toBe(true);

    const healthzRes = await fetch(`${baseUrl}/healthz`);
    expect(healthzRes.status).toBe(200);
  });

  it('returns public Mombasa pricing and catalog data on /api/public/catalog', async () => {
    const res = await fetch(`${baseUrl}/api/public/catalog`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.pricing?.retail).toBeGreaterThan(0);
    expect(body.pricing?.institution).toBeGreaterThan(0);
    expect(Array.isArray(body.deliveryAreas)).toBe(true);
  });

  it('blocks unauthenticated access to protected admin & reporting endpoints', async () => {
    for (const protectedPath of [
      '/api/orders',
      '/api/audit-logs',
      '/api/reports/export-datasets.csv',
      '/api/reports/daily-summary.pdf',
    ]) {
      const res = await fetch(`${baseUrl}${protectedPath}`);
      expect(res.status, `${protectedPath} should reject unauthenticated access`).toBe(401);
    }
  });

  it('validates login inputs with Zod (400), rejects bad password (401), and grants admin access (200)', async () => {
    const badInput = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'invalid-email', password: '' }),
    });
    expect(badInput.status).toBe(400);

    const wrongPass = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'jkiiru8251@gmail.com', password: 'WrongPassword123' }),
    });
    expect(wrongPass.status).toBe(401);

    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'jkiiru8251@gmail.com', password: 'VitestApiAdmin#2026' }),
    });
    expect(loginRes.status).toBe(200);
    const loginBody = (await loginRes.json()) as any;
    expect(typeof loginBody.token).toBe('string');
    expect(loginBody.user?.role).toBe('admin');

    const headers = { Authorization: `Bearer ${loginBody.token}` };

    const csvRes = await fetch(`${baseUrl}/api/reports/export-datasets.csv?dataset=orders`, {
      headers,
    });
    expect(csvRes.status).toBe(200);
    const csvText = await csvRes.text();
    expect(csvText).toContain('Order Number');

    const pdfRes = await fetch(`${baseUrl}/api/reports/daily-summary.pdf`, { headers });
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers.get('content-type')).toContain('application/pdf');
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBuf.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
