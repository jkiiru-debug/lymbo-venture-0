import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lymbo-db-test-'));
const tempDbPath = path.join(tempDir, 'test.db');

process.env.VITEST = 'true';
process.env.LYMBO_DB = tempDbPath;
process.env.LYMBO_DEMO = '1';
process.env.LYMBO_ADMIN_PASSWORD = 'VitestStrongAdmin#2026';

describe('SQLite Database, Immutability & Daily PDF Summary Service', () => {
  let sqliteMod: typeof import('../src/db/lymboSqlite.ts');
  let adminInitMod: typeof import('../src/config/superAdminInit.ts');
  let summaryMod: typeof import('../src/services/dailySummaryService.ts');

  beforeAll(async () => {
    sqliteMod = await import('../src/db/lymboSqlite.ts');
    adminInitMod = await import('../src/config/superAdminInit.ts');
    summaryMod = await import('../src/services/dailySummaryService.ts');
  });

  afterAll(() => {
    try {
      sqliteMod?.closeDb();
    } catch {
      // ignore
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('bootstraps super-admin lock state with salted scrypt hash', () => {
    const result = adminInitMod.initializeSuperAdminDatabase({ enforceLockedCredentials: true });
    expect(result.locksVerified.valid).toBe(true);
    expect(result.locksVerified.passwordVerified).toBe(true);

    const admin = sqliteMod.queryOne<{ email: string; password_hash: string; role: string; status: string }>(
      `SELECT email, password_hash, role, status FROM staff WHERE LOWER(email) = LOWER(?)`,
      sqliteMod.SUPER_ADMIN_EMAIL
    );
    expect(admin).toBeTruthy();
    expect(admin?.role).toBe('admin');
    expect(admin?.status).toBe('active');
    expect(admin?.password_hash.startsWith('scrypt$')).toBe(true);
    expect(sqliteMod.verifyPassword('VitestStrongAdmin#2026', admin!.password_hash)).toBe(true);
    expect(sqliteMod.verifyPassword('WrongPassword', admin!.password_hash)).toBe(false);
  });

  it('resolves Mombasa area transport fees accurately', () => {
    expect(sqliteMod.resolveOrderTransportFee(null, 'Nyali')).toBe(100);
    expect(sqliteMod.resolveOrderTransportFee(null, 'Mombasa Island')).toBe(150);
    expect(sqliteMod.resolveOrderTransportFee(null, 'Tudor')).toBe(250);
    expect(sqliteMod.resolveOrderTransportFee(null, 'Mtwapa')).toBe(500);
  });

  it('enforces append-only audit_logs immutability via SQLite triggers', () => {
    sqliteMod.audit(
      'TEST_ACTION',
      'order-1',
      'SO-TEST-001',
      'orders',
      { note: 'Initial entry' },
      { id: 1, name: 'Test Admin', role: 'admin', isSuperAdmin: true }
    );

    const log = sqliteMod.queryOne<{ id: number; action: string }>(
      `SELECT id, action FROM audit_logs ORDER BY id DESC LIMIT 1`
    );
    expect(log).toBeTruthy();
    expect(log?.action).toBe('TEST_ACTION');

    expect(() =>
      sqliteMod.execRun(`UPDATE audit_logs SET action = 'TAMPERED' WHERE id = ?`, log!.id)
    ).toThrow(/append-only/i);

    expect(() => sqliteMod.execRun(`DELETE FROM audit_logs WHERE id = ?`, log!.id)).toThrow(
      /append-only/i
    );
  });

  it('compiles daily executive summary report and builds valid PDF bytes', () => {
    const report = summaryMod.compileDailySummaryReport();
    expect(report.reportDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(report.inventory).toBeTruthy();
    expect(Array.isArray(report.inventory.lowStockAlerts)).toBe(true);

    const pdf = summaryMod.generateDailySummaryPdf(report);
    expect(pdf.filename).toMatch(/^lymbo-daily-summary-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(pdf.pageCount).toBeGreaterThanOrEqual(1);
    expect(pdf.buffer.subarray(0, 5).toString('utf8')).toBe('%PDF-');
  });
});
