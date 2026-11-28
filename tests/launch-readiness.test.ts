import fs from 'node:fs';
import type http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lymbo-launch-test-'));
const tempDbPath = path.join(tempDir, 'launch-test.db');

process.env.VITEST = 'true';
process.env.NODE_ENV = 'test';
process.env.LYMBO_DB = tempDbPath;
process.env.LYMBO_DEMO = '1';
process.env.LYMBO_BACKUP_DIR = path.join(tempDir, 'backups');
process.env.LYMBO_ADMIN_PASSWORD = 'LaunchAdmin#2026Strong!';
process.env.SESSION_SECRET = 'launch-readiness-test-session-secret-key';
process.env.EMAIL_SIMULATE_OUTBOX = 'true';

describe('Launch Readiness Verification Suite (Phase 3)', () => {
  let server: http.Server;
  let baseUrl = '';
  let sqliteMod: typeof import('../src/db/lymboSqlite.ts');
  let superAdminMod: typeof import('../src/config/superAdminInit.ts');
  let darajaMod: typeof import('../src/services/darajaService.ts');
  let emailMod: typeof import('../src/services/emailService.ts');

  beforeAll(async () => {
    sqliteMod = await import('../src/db/lymboSqlite.ts');
    superAdminMod = await import('../src/config/superAdminInit.ts');
    darajaMod = await import('../src/services/darajaService.ts');
    emailMod = await import('../src/services/emailService.ts');
    const serverMod = await import('../server.ts');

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
      sqliteMod?.closeDb();
    } catch {
      // ignore
    }
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('enforces staff login success, failure, and account lockout after 5 bad password attempts', async () => {
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'jkiiru8251@gmail.com',
        password: 'LaunchAdmin#2026Strong!',
      }),
    });
    expect(adminLogin.status).toBe(200);
    const adminBody = (await adminLogin.json()) as { token: string };
    expect(adminBody.token).toBeTruthy();

    // Provision a dedicated sales officer for lockout & RBAC tests
    const staffEmail = 'grace.lockout@lymbo.test';
    const createStaffRes = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminBody.token}`,
      },
      body: JSON.stringify({
        full_name: 'Grace Mombasa',
        email: staffEmail,
        password: 'StaffPassword#2026',
        role: 'sales_officer',
        department: 'Sales',
      }),
    });
    expect(createStaffRes.status).toBe(201);

    // Valid login succeeds
    const validStaffLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: staffEmail, password: 'StaffPassword#2026' }),
    });
    expect(validStaffLogin.status).toBe(200);

    // 5 consecutive failed logins trigger account lockout (HTTP 429 on attempt #6 even with valid password)
    for (let attempt = 1; attempt <= 5; attempt++) {
      const badRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: staffEmail, password: 'WrongPasswordAttempt' }),
      });
      expect(badRes.status).toBe(401);
    }

    const lockedRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: staffEmail, password: 'StaffPassword#2026' }),
    });
    expect(lockedRes.status).toBe(429);
    const lockedBody = (await lockedRes.json()) as { error: string };
    expect(lockedBody.error).toMatch(/Too many failed login attempts/i);
  });

  it('handles order creation, approval, and Safaricom Daraja M-Pesa callback confirmation & failure paths', async () => {
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'jkiiru8251@gmail.com',
        password: 'LaunchAdmin#2026Strong!',
      }),
    });
    const { token } = (await adminLogin.json()) as { token: string };

    // 1. Place public storefront order
    const orderRes = await fetch(`${baseUrl}/api/public/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customer_name: 'Bahari Beach Hotel',
        customer_phone: '0722123456',
        customer_email: 'procurement@baharihotel.co.ke',
        customer_type: 'retail',
        area: 'Nyali',
        address: 'Links Road, Nyali',
        quantity: 4,
        payment_method: 'mpesa',
      }),
    });
    expect(orderRes.status).toBe(201);
    const createdOrder = (await orderRes.json()) as {
      order: { id: number; order_number: string; total: number; status: string };
    };
    expect(createdOrder.order.status).toBe('pending');
    const orderId = createdOrder.order.id;
    const orderNumber = createdOrder.order.order_number;

    // 2. Approve order as admin (sends confirmation in test simulation)
    const approveRes = await fetch(`${baseUrl}/api/orders/${orderId}/approve`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as { order: { status: string } };
    expect(approveBody.order.status).toBe('approved');

    // 3. Malformed webhook payload rejected with 400
    const malformedRes = await fetch(`${baseUrl}/api/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ invalid: true }),
    });
    expect(malformedRes.status).toBe(400);

    // 4. Failed M-Pesa PIN / cancelled prompt callback (ResultCode 1032) records failure without clearing order
    const failedCbRes = await fetch(`${baseUrl}/api/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Body: {
          stkCallback: {
            MerchantRequestID: 'MR-FAIL-1',
            CheckoutRequestID: 'ws_CO_FAIL_1',
            ResultCode: 1032,
            ResultDesc: 'Request cancelled by user',
            AccountReference: orderNumber,
          },
        },
      }),
    });
    expect(failedCbRes.status).toBe(200);
    const failedCbBody = (await failedCbRes.json()) as { ok: boolean; status: string };
    expect(failedCbBody.ok).toBe(false);
    expect(failedCbBody.status).toBe('FAILED');

    // 5. Successful Daraja M-Pesa webhook callback (ResultCode 0) confirms order & records payment
    const paidCbRes = await fetch(`${baseUrl}/api/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Body: {
          stkCallback: {
            MerchantRequestID: 'MR-OK-1',
            CheckoutRequestID: 'ws_CO_OK_1',
            ResultCode: 0,
            ResultDesc: 'The service request is processed successfully.',
            CallbackMetadata: {
              Item: [
                { Name: 'Amount', Value: createdOrder.order.total },
                { Name: 'MpesaReceiptNumber', Value: 'UJK82917XP' },
                { Name: 'AccountReference', Value: orderNumber },
                { Name: 'PhoneNumber', Value: '254722123456' },
              ],
            },
          },
        },
      }),
    });
    expect(paidCbRes.status).toBe(200);
    const paidCbBody = (await paidCbRes.json()) as { ok: boolean; status: string; receipt: string; orderNumber: string };
    expect(paidCbBody.ok).toBe(true);
    expect(paidCbBody.status).toBe('PAID');
    expect(paidCbBody.receipt).toBe('UJK82917XP');
    expect(paidCbBody.orderNumber).toBe(orderNumber);

    const detailRes = await fetch(`${baseUrl}/api/orders/${orderId}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const detail = (await detailRes.json()) as {
      status: string;
      mpesa_transaction_code: string;
      balance: number;
      dispatch_cleared: boolean;
    };
    expect(detail.status).toBe('confirmed');
    expect(detail.mpesa_transaction_code).toBe('UJK82917XP');
    expect(detail.balance).toBe(0);
    expect(detail.dispatch_cleared).toBe(true);
  });

  it('enforces verifySuperAdminLockState invariants and blocks non-admin privilege escalation', async () => {
    const lockState = superAdminMod.verifySuperAdminLockState();
    expect(lockState.valid).toBe(true);
    expect(lockState.exclusiveAdminCount).toBe(1);
    expect(lockState.otherAdminsCount).toBe(0);
    expect(lockState.passwordVerified).toBe(true);
    expect(lockState.installedTriggers.length).toBeGreaterThanOrEqual(9);

    // Log in as super-admin and create a non-admin staff user
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'jkiiru8251@gmail.com',
        password: 'LaunchAdmin#2026Strong!',
      }),
    });
    const { token: adminToken } = (await adminLogin.json()) as { token: string };

    const staffRes = await fetch(`${baseUrl}/api/staff`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({
        full_name: 'Dispatch Lead',
        email: 'dispatch.rbac@lymbo.test',
        password: 'DispatchRbac#2026',
        role: 'dispatch_officer',
      }),
    });
    const staffCreated = (await staffRes.json()) as { id: number };

    const staffLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'dispatch.rbac@lymbo.test', password: 'DispatchRbac#2026' }),
    });
    const { token: staffToken } = (await staffLogin.json()) as { token: string };

    // Non-admin blocked from super-admin endpoints with 403
    const configRes = await fetch(`${baseUrl}/api/admin/config`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    expect(configRes.status).toBe(403);

    const auditRes = await fetch(`${baseUrl}/api/audit-logs`, {
      headers: { Authorization: `Bearer ${staffToken}` },
    });
    expect(auditRes.status).toBe(403);

    // Attempting to promote any staff account to admin fails 403 even for super-admin
    const promoteRes = await fetch(`${baseUrl}/api/staff/${staffCreated.id}/role`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ role: 'admin' }),
    });
    expect(promoteRes.status).toBe(403);
  });

  it('safely defaults Daraja to sandbox and refuses unconfigured simulation in production', async () => {
    const prevEnv = process.env.DARAJA_ENVIRONMENT;
    const prevCallback = process.env.DARAJA_CALLBACK_URL;
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSim = process.env.EMAIL_SIMULATE_OUTBOX;
    const prevResend = process.env.RESEND_API_KEY;
    const prevSmtpPass = process.env.SMTP_PASS;
    const prevGmailPass = process.env.GMAIL_APP_PASSWORD;

    try {
      delete process.env.DARAJA_ENVIRONMENT;
      delete process.env.DARAJA_CALLBACK_URL;
      const sandboxCfg = darajaMod.getDarajaConfig();
      expect(sandboxCfg.environment).toBe('sandbox');
      expect(sandboxCfg.callbackUrl).not.toContain('lymboventures.co.ke');

      process.env.DARAJA_ENVIRONMENT = 'production';
      await expect(
        darajaMod.initiateStkPush({
          orderId: 'SO-TEST-PROD',
          phone: '0722000000',
          amount: 500,
        })
      ).rejects.toThrow(/DARAJA_ENVIRONMENT is set to production/i);

      process.env.NODE_ENV = 'production';
      process.env.EMAIL_SIMULATE_OUTBOX = 'true';
      delete process.env.RESEND_API_KEY;
      delete process.env.SMTP_PASS;
      delete process.env.GMAIL_APP_PASSWORD;
      sqliteMod.execRun('UPDATE email_settings SET smtp_pass_enc = NULL WHERE id = 1');
      const emailOutcome = await emailMod.dispatchEmailMessage({
        toEmail: 'customer@example.com',
        subject: 'Production guard test',
        textBody: 'Should fail loudly when SMTP & Resend are unconfigured',
      });
      expect(emailOutcome.ok).toBe(false);
      expect(emailOutcome.errorMessage).toMatch(/not configured/i);
    } finally {
      if (prevEnv === undefined) delete process.env.DARAJA_ENVIRONMENT;
      else process.env.DARAJA_ENVIRONMENT = prevEnv;
      if (prevCallback === undefined) delete process.env.DARAJA_CALLBACK_URL;
      else process.env.DARAJA_CALLBACK_URL = prevCallback;
      if (prevResend === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = prevResend;
      if (prevSmtpPass === undefined) delete process.env.SMTP_PASS;
      else process.env.SMTP_PASS = prevSmtpPass;
      if (prevGmailPass === undefined) delete process.env.GMAIL_APP_PASSWORD;
      else process.env.GMAIL_APP_PASSWORD = prevGmailPass;
      process.env.NODE_ENV = prevNodeEnv;
      process.env.EMAIL_SIMULATE_OUTBOX = prevSim;
    }
  });
});
