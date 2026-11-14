import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import type { NextFunction, Request, Response } from 'express';
import { initializeSuperAdminDatabase } from './src/config/superAdminInit.ts';

import {
  ALL_PERMISSIONS,
  BACKUP_DIR,
  DB_PATH,
  DEPARTMENT_FOR_ROLE,
  DUMMY_HASH,
  LOCK_MINUTES,
  MAX_FAILED_LOGINS,
  MOMBASA_DELIVERY_AREAS,
  SESSION_MINUTES,
  STAFF_PUBLIC_COLS,
  SUPER_ADMIN_EMAIL,
  SUPER_ADMIN_ONLY_PERMS,
  VALID_ROLES,
  audit,
  auditSecurityAlert,
  authenticateRequest,
  buildFrontendUserPayload,
  currentPrice,
  effectivePermissions,
  execRun,
  getDb,
  hasPerm,
  hashPassword,
  isSuperAdminActor,
  isSuperAdminEmail,
  nextDeliveryNoteNo,
  nextNumber,
  nowStr,
  orderDetail,
  ordersList,
  passwordProblem,
  queryAll,
  queryOne,
  sendOutboxEmail,
  sha256Hex,
  staffPublic,
  stockOnHand,
  syncInvoices,
  todayStr,
  verifyPassword,
  verifySessionSuperAdmin,
} from './src/db/lymboSqlite.ts';
import type { ActorContext, StaffRow } from './src/db/lymboSqlite.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize SQLite master database and enforce locked Super-Admin policy on boot
initializeSuperAdminDatabase({ enforceLockedCredentials: true });

const app = express();

function parsePort(): number {
  const portArgIdx = process.argv.indexOf('--port');
  if (portArgIdx !== -1 && process.argv[portArgIdx + 1]) {
    const val = parseInt(process.argv[portArgIdx + 1], 10);
    if (!isNaN(val) && val > 0 && val !== 8080) return val;
  }
  for (const arg of process.argv.slice(2)) {
    const val = parseInt(arg, 10);
    if (!isNaN(val) && val > 0 && val !== 8080) return val;
  }
  if (process.env.APP_PORT) {
    const val = parseInt(process.env.APP_PORT, 10);
    if (!isNaN(val) && val > 0 && val !== 8080) return val;
  }
  return 3000;
}

const PORT = parsePort();
const HOST = '0.0.0.0';
const SESSION_COOKIE = 'lymbo_session';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface AuthedRequest extends Request {
  actor?: ActorContext;
}

app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-api-key');
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication requests from this IP. Please try again shortly.' },
});

function getClientMeta(req: Request): { ip: string; ua: string } {
  const xff = req.headers['x-forwarded-for'];
  const ip =
    (typeof xff === 'string' ? xff.split(',')[0].trim() : '') ||
    req.socket.remoteAddress ||
    'unknown';
  const ua = String(req.headers['user-agent'] || '').slice(0, 200);
  return { ip, ua };
}

function resolveActor(req: Request): ActorContext | null {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const cookieToken = typeof req.cookies?.[SESSION_COOKIE] === 'string' ? req.cookies[SESSION_COOKIE] : undefined;
  const apiKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : undefined;
  const actor = authenticateRequest(authHeader, cookieToken, apiKey);
  if (!actor) return null;
  const meta = getClientMeta(req);
  return { ...actor, ip: meta.ip, ua: meta.ua };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const actor = resolveActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Log in first (Authorization: Bearer <token> or session cookie)' });
    return;
  }
  req.actor = actor;
  next();
}

function requirePerm(perm: string) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const actor = resolveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Log in first (Authorization: Bearer <token> or session cookie)' });
      return;
    }
    req.actor = actor;
    if (perm && !hasPerm(actor, perm)) {
      const isAdminConfigPerm =
        perm.startsWith('staff:') ||
        perm.startsWith('audit:') ||
        perm.startsWith('backup:') ||
        perm.startsWith('settings:');
      if (isAdminConfigPerm) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          actor.id ?? null,
          req.originalUrl,
          'security',
          {
            severity: 'HIGH',
            requiredPermission: perm,
            endpoint: req.originalUrl,
            method: req.method,
          },
          actor
        );
      }
      res.status(403).json({ error: `Forbidden: requires ${perm}` });
      return;
    }
    next();
  };
}

function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  const actor = resolveActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Log in first (Authorization: Bearer <token> or session cookie)' });
    return;
  }
  req.actor = actor;
  const verification = verifySessionSuperAdmin(actor);
  if (!verification.verified || !isSuperAdminActor(actor)) {
    auditSecurityAlert(
      'SECURITY_ALERT_PRIVILEGE_ESCALATION',
      actor.id ?? null,
      req.originalUrl,
      'security',
      {
        severity: 'CRITICAL',
        endpoint: req.originalUrl,
        method: req.method,
        reason: verification.reason || 'non_super_admin_session',
      },
      actor
    );
    res.status(403).json({
      error: `Security Alert: super-admin rights and audit governance are locked exclusively to ${SUPER_ADMIN_EMAIL}`,
    });
    return;
  }
  next();
}

function setSessionCookie(res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: SESSION_MINUTES * 60 * 1000,
  });
}

function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

function handleSqliteError(res: Response, err: any): void {
  const msg = String(err?.message || 'Database error');
  if (msg.includes('UNIQUE') || msg.includes('CHECK') || msg.includes('FOREIGN KEY') || msg.includes('NOT NULL')) {
    res.status(400).json({ error: `Database rule failed: ${msg}` });
    return;
  }
  console.error('[Lymbo API Error]', err);
  res.status(500).json({ error: 'Server error' });
}

// ============================================================================
// HEALTH
// ============================================================================
app.get(['/healthz', '/api/health'], (_req, res) => {
  res.status(200).json({
    status: 'ok',
    service: 'Lymbo Ventures Master Operations API',
    database: DB_PATH,
    timestamp: new Date().toISOString(),
  });
});

// ============================================================================
// PUBLIC STOREFRONT ENDPOINTS
// ============================================================================
app.get('/api/public/catalog', (_req, res) => {
  try {
    const products = queryAll('SELECT * FROM products WHERE active = 1 ORDER BY id');
    const retailPrice = currentPrice(1, 'retail') ?? 500;
    const institutionPrice = currentPrice(1, 'institution') ?? 650;
    const stock = stockOnHand();
    const primaryStock = stock.find((s) => s.product_id === 1)?.in_stock ?? 0;

    res.json({
      products,
      pricing: {
        retail: retailPrice,
        institution: institutionPrice,
      },
      stockTrays: Math.max(0, Number(primaryStock)),
      deliveryAreas: MOMBASA_DELIVERY_AREAS,
      business: {
        name: 'Lymbo Ventures General Supplies',
        city: 'Mombasa, Kenya',
        whatsappNumber: '254727811266',
        whatsappDisplay: '0727 811 266',
        phoneDisplay: '+254 727 811 266',
        email: 'lymboventures0@gmail.com',
        mpesaPaybill: '625625',
        mpesaAccountName: 'Lymbo Ventures Ltd',
        hours: 'Mon-Sat: 7:00 AM - 6:30 PM | Sun: 8:00 AM - 2:00 PM',
      },
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/public/orders', (req, res) => {
  try {
    const phone = String(req.query.phone || '').replace(/[^0-9]/g, '');
    const ref = String(req.query.ref || '').trim().toUpperCase();

    if (!phone && !ref) {
      res.status(400).json({ error: 'Provide phone or ref query parameter to look up orders' });
      return;
    }

    let sql = `
      SELECT o.id, o.order_number, o.order_date, o.status, o.source,
             c.name AS customer_name, c.phone AS customer_phone, c.area, c.address, c.type AS customer_type,
             COALESCE((SELECT SUM(quantity) FROM order_items WHERE order_id = o.id), 0) AS trays,
             COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS total,
             COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid,
             (SELECT tracking_number FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS tracking_number,
             (SELECT status FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS shipment_status,
             (SELECT invoice_number FROM invoices WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS invoice_number
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
    `;

    const params: any[] = [];
    if (ref) {
      sql += ' WHERE UPPER(o.order_number) = ?';
      params.push(ref);
    } else {
      const tail = phone.length >= 9 ? phone.slice(-9) : phone;
      sql += " WHERE REPLACE(REPLACE(COALESCE(c.phone,''), '+', ''), ' ', '') LIKE ?";
      params.push(`%${tail}%`);
    }

    sql += ' ORDER BY o.id DESC LIMIT 50';
    const list = queryAll<Record<string, any>>(sql, ...params).map((r) => ({
      ...r,
      balance: Number(r.total) - Number(r.paid),
    }));

    res.json({ orders: list });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/orders', (req, res) => {
  try {
    const {
      customer_name,
      customer_phone,
      customer_type = 'retail',
      area = 'Nyali',
      address = '',
      quantity,
      payment_method = 'mpesa',
      notes = '',
    } = req.body || {};

    const cleanName = String(customer_name || '').trim();
    const cleanPhone = String(customer_phone || '').trim();
    const qty = Number(quantity);
    const cType = customer_type === 'institution' ? 'institution' : 'retail';

    if (!cleanName || !cleanPhone) {
      res.status(400).json({ error: 'Customer name and phone number are required' });
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0 || qty > 2000) {
      res.status(400).json({ error: 'Quantity must be a whole number of trays between 1 and 2000' });
      return;
    }

    const unitPrice = currentPrice(1, cType) ?? (cType === 'institution' ? 650 : 500);
    const areaMeta = MOMBASA_DELIVERY_AREAS.find((a) => a.area.toLowerCase() === String(area).toLowerCase());
    const areaName = areaMeta ? areaMeta.area : String(area || 'Nyali');

    const db = getDb();
    db.exec('BEGIN');
    try {
      const digits = cleanPhone.replace(/[^0-9]/g, '');
      const tail = digits.length >= 9 ? digits.slice(-9) : digits;
      let existingCust = tail
        ? queryOne<{ id: number }>(
            "SELECT id FROM customers WHERE REPLACE(REPLACE(COALESCE(phone,''), '+', ''), ' ', '') LIKE ? LIMIT 1",
            `%${tail}%`
          )
        : null;

      let customerId: number;
      if (existingCust) {
        customerId = existingCust.id;
        execRun(
          'UPDATE customers SET name = ?, area = ?, address = ?, type = ? WHERE id = ?',
          cleanName,
          areaName,
          String(address || '').trim() || areaName,
          cType,
          customerId
        );
      } else {
        const cRes = execRun(
          'INSERT INTO customers (name, type, phone, area, address) VALUES (?, ?, ?, ?, ?)',
          cleanName,
          cType,
          cleanPhone,
          areaName,
          String(address || '').trim() || areaName
        );
        customerId = cRes.lastInsertRowid;
      }

      const year = new Date().getUTCFullYear();
      const orderNumber = nextNumber('orders', 'order_number', `SO-${year}-`, 3);
      const oRes = execRun(
        `INSERT INTO orders (order_number, customer_id, order_date, status, source)
         VALUES (?, ?, date('now'), 'pending', 'web')`,
        orderNumber,
        customerId
      );
      const orderId = oRes.lastInsertRowid;

      execRun(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, 1, ?, ?)',
        orderId,
        qty,
        unitPrice
      );

      const orderTotal = qty * unitPrice;
      const trackingNumber = nextNumber('shipments', 'tracking_number', 'LV-TRK-', 4);
      execRun(
        `INSERT INTO shipments (tracking_number, order_id, destination, carrier, status, eta)
         VALUES (?, ?, ?, 'Lymbo Fleet', 'Pending Dispatch', ?)`,
        trackingNumber,
        orderId,
        `${areaName}${address ? ' - ' + String(address).trim() : ''}`,
        areaMeta?.etaHours || 'Same day'
      );

      const invoiceNumber = nextNumber('invoices', 'invoice_number', `INV-${year}-`, 4);
      execRun(
        `INSERT INTO invoices (invoice_number, customer_id, order_id, total, status, issue_date, due_date, items_summary)
         VALUES (?, ?, ?, ?, 'Pending', date('now'), date('now', '+14 days'), ?)`,
        invoiceNumber,
        customerId,
        orderId,
        orderTotal,
        `${qty} x Eggs (tray of 30) [${payment_method}${notes ? ' | ' + String(notes).slice(0, 80) : ''}]`
      );

      const meta = getClientMeta(req);
      audit(
        'PUBLIC_ORDER_PLACED',
        orderId,
        orderNumber,
        'orders',
        { customer: cleanName, area: areaName, trays: qty, total: orderTotal, payment_method },
        { id: null, name: cleanName, role: 'customer', ip: meta.ip, ua: meta.ua }
      );

      db.exec('COMMIT');

      const detail = orderDetail(orderId);
      res.status(201).json({
        order: detail,
        deliveryFeeEstimate: areaMeta?.fee ?? 100,
        tracking_number: trackingNumber,
        invoice_number: invoiceNumber,
      });
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/tickets', (req, res) => {
  try {
    const { customer_name, subject, priority = 'Medium' } = req.body || {};
    const name = String(customer_name || '').trim();
    const subj = String(subject || '').trim();
    if (!name || !subj) {
      res.status(400).json({ error: 'Name and inquiry subject are required' });
      return;
    }
    const prio = ['High', 'Medium', 'Low'].includes(priority) ? priority : 'Medium';
    const ticketNo = nextNumber('support_tickets', 'ticket_number', 'SUP-', 4);
    const tRes = execRun(
      'INSERT INTO support_tickets (ticket_number, customer_name, subject, priority, status) VALUES (?, ?, ?, ?, ?)',
      ticketNo,
      name,
      subj,
      prio,
      'Open'
    );
    const created = queryOne('SELECT * FROM support_tickets WHERE id = ?', tRes.lastInsertRowid);
    res.status(201).json(created);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// AUTHENTICATION & STAFF REGISTRATION / VERIFICATION
// ============================================================================
app.post('/api/staff/register', authRateLimiter, (req, res) => {
  try {
    const { full_name, email, password, requested_position = 'sales_officer', department } = req.body || {};
    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const position = String(requested_position || 'sales_officer').trim();

    if (!cleanName || !EMAIL_RE.test(cleanEmail)) {
      res.status(400).json({ error: 'full_name and a valid email are required' });
      return;
    }
    const pwErr = passwordProblem(password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    const allowedPositions = VALID_ROLES.filter((r) => r !== 'admin');
    if (!allowedPositions.includes(position as any)) {
      res.status(400).json({ error: `requested_position must be one of: ${allowedPositions.join(', ')}` });
      return;
    }
    if (queryOne('SELECT id FROM staff WHERE email = ?', cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }

    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    const dept = String(department || '').trim() || DEPARTMENT_FOR_ROLE[position] || 'Operations';
    const meta = getClientMeta(req);

    const insertRes = execRun(
      `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verification_code, verification_expires_at)
       VALUES (?, ?, ?, 'unassigned', ?, ?, 'pending_verification', ?, ?)`,
      cleanName,
      cleanEmail,
      hashPassword(password),
      position,
      dept,
      code,
      nowStr(0, 1)
    );

    sendOutboxEmail(
      cleanEmail,
      'Verify your Lymbo Ventures staff account',
      'verification_code',
      `Hello ${cleanName}, your 6-digit verification code is ${code}. It expires in 24 hours.`
    );

    audit(
      'STAFF_REGISTERED',
      insertRes.lastInsertRowid,
      cleanName,
      'staff',
      { requested_position: position, email: cleanEmail },
      { id: insertRes.lastInsertRowid, name: cleanName, role: 'unassigned', ip: meta.ip, ua: meta.ua }
    );

    const responseBody: Record<string, unknown> = {
      message: 'Registered. Verify your email with the 6-digit code, then await administrator approval.',
      email: cleanEmail,
      status: 'pending_verification',
    };
    if (!process.env.SMTP_HOST) {
      responseBody.simulatedOutboxCode = code;
    }

    res.status(201).json(responseBody);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/staff/verify', authRateLimiter, (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE email = ?', email);

    let codeMatch = false;
    if (u && u.verification_code && code.length === u.verification_code.length) {
      codeMatch = crypto.timingSafeEqual(Buffer.from(code), Buffer.from(u.verification_code));
    }

    if (
      !u ||
      u.status !== 'pending_verification' ||
      !codeMatch ||
      (u.verification_expires_at || '') < nowStr()
    ) {
      res.status(400).json({ error: 'Invalid or expired 6-digit verification code' });
      return;
    }

    // Strict Rule: Email verification updates status ONLY to 'pending_approval',
    // keeps role as 'unassigned', and NEVER issues a session token or cookie.
    execRun(
      `UPDATE staff
       SET status = 'pending_approval',
           role = 'unassigned',
           verified_at = ?,
           verification_code = NULL,
           verification_expires_at = NULL
       WHERE id = ?`,
      nowStr(),
      u.id
    );

    const meta = getClientMeta(req);
    audit(
      'EMAIL_VERIFIED',
      u.id,
      u.full_name,
      'staff',
      { new_status: 'pending_approval' },
      { id: u.id, name: u.full_name, role: 'unassigned', ip: meta.ip, ua: meta.ua }
    );

    res.status(200).json({
      message: 'Email verified. Your account is now awaiting administrator review and role assignment.',
      status: 'pending_approval',
      email: u.email,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/auth/login', authRateLimiter, (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const meta = getClientMeta(req);

    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE email = ?', email);
    if (!u) {
      verifyPassword(password, DUMMY_HASH);
      audit(
        'AUTH_LOGIN_BLOCKED',
        null,
        email || 'unknown',
        'auth',
        { reason: 'unknown email' },
        { id: null, name: 'anonymous', role: 'anonymous', ip: meta.ip, ua: meta.ua }
      );
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    const actor: ActorContext = {
      id: u.id,
      name: u.full_name,
      email: u.email,
      role: u.role,
      isSuperAdmin: isSuperAdminEmail(u.email) && u.role === 'admin',
      ip: meta.ip,
      ua: meta.ua,
    };

    if (u.locked_until && u.locked_until > nowStr()) {
      audit('AUTH_LOGIN_BLOCKED', u.id, u.full_name, 'auth', { reason: 'account locked' }, actor);
      res.status(429).json({ error: 'Too many failed login attempts. Try again in 15 minutes.' });
      return;
    }

    if (!verifyPassword(password, u.password_hash || '')) {
      const failed = (u.failed_logins || 0) + 1;
      const locked = failed >= MAX_FAILED_LOGINS ? nowStr(LOCK_MINUTES) : null;
      execRun(
        'UPDATE staff SET failed_logins = ?, locked_until = ? WHERE id = ?',
        locked ? 0 : failed,
        locked,
        u.id
      );
      audit(
        'AUTH_LOGIN_BLOCKED',
        u.id,
        u.full_name,
        'auth',
        { reason: 'wrong password', locked: Boolean(locked) },
        actor
      );
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }

    // Strict Rule: NO auto-activation. Reject any non-active account with 403 Forbidden.
    if (u.status !== 'active') {
      audit('AUTH_LOGIN_BLOCKED', u.id, u.full_name, 'auth', { reason: u.status }, actor);
      const messages: Record<string, string> = {
        pending_verification: 'Verify your email address with your 6-digit code first.',
        pending_approval: 'Your account is awaiting administrator approval.',
        rejected: u.rejection_reason
          ? `Your registration was not approved: ${u.rejection_reason}`
          : 'Your registration was not approved.',
        suspended: 'Your account has been suspended by an administrator.',
      };
      res.status(403).json({
        error: messages[u.status] || 'Account is not active.',
        status: u.status,
      });
      return;
    }

    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = sha256Hex(token);
    execRun(
      'INSERT INTO sessions (token_hash, staff_id, expires_at) VALUES (?, ?, ?)',
      tokenHash,
      u.id,
      nowStr(SESSION_MINUTES)
    );
    execRun(
      'UPDATE staff SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?',
      nowStr(),
      u.id
    );
    audit('AUTH_LOGIN_SUCCESS', u.id, u.full_name, 'auth', null, actor);

    setSessionCookie(res, token);
    const pub = staffPublic(u.id)!;
    res.json({
      token,
      expires_in_minutes: SESSION_MINUTES,
      user: buildFrontendUserPayload(pub),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/auth/logout', (req: AuthedRequest, res) => {
  try {
    const actor = resolveActor(req);
    if (actor?.tokenHash) {
      execRun('DELETE FROM sessions WHERE token_hash = ?', actor.tokenHash);
      audit('AUTH_LOGOUT', actor.id, actor.name, 'auth', null, actor);
    }
    clearSessionCookie(res);
    res.json({ message: 'Logged out' });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  try {
    const actor = req.actor!;
    if (actor.id === null) {
      res.json(
        buildFrontendUserPayload({
          id: null,
          full_name: actor.name,
          role: actor.role,
          status: 'active',
        })
      );
      return;
    }
    const pub = staffPublic(actor.id);
    if (!pub) {
      res.status(401).json({ error: 'Account no longer exists' });
      return;
    }
    res.json(buildFrontendUserPayload(pub));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/admin/me', (req, res) => {
  try {
    const actor = resolveActor(req);
    if (!actor) {
      res.status(401).json({ authenticated: false, user: null });
      return;
    }
    if (actor.id === null) {
      res.json({
        authenticated: true,
        user: buildFrontendUserPayload({
          id: null,
          full_name: actor.name,
          role: actor.role,
          status: 'active',
        }),
      });
      return;
    }
    const pub = staffPublic(actor.id);
    if (!pub) {
      res.status(401).json({ authenticated: false, user: null });
      return;
    }
    res.json({
      authenticated: true,
      user: buildFrontendUserPayload(pub),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  try {
    const actor = req.actor!;
    if (actor.id === null) {
      res.status(400).json({ error: 'Not available for API key authentication' });
      return;
    }
    const { old_password, new_password } = req.body || {};
    const u = queryOne<{ password_hash: string }>('SELECT password_hash FROM staff WHERE id = ?', actor.id);
    if (!u || !verifyPassword(String(old_password || ''), u.password_hash)) {
      res.status(400).json({ error: 'Current password is incorrect' });
      return;
    }
    const pwErr = passwordProblem(new_password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    execRun('UPDATE staff SET password_hash = ? WHERE id = ?', hashPassword(new_password), actor.id);
    if (actor.tokenHash) {
      execRun('DELETE FROM sessions WHERE staff_id = ? AND token_hash != ?', actor.id, actor.tokenHash);
    }
    audit('PASSWORD_RESET_COMPLETED', actor.id, actor.name, 'staff', { by: 'self' }, actor);
    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/security/session-verify', (req, res) => {
  try {
    const actor = resolveActor(req);
    const verification = verifySessionSuperAdmin(actor);
    const screen = typeof req.query.screen === 'string' ? req.query.screen.trim().slice(0, 100) : null;

    if (actor && !verification.verified && screen) {
      auditSecurityAlert(
        'SECURITY_ALERT_ADMIN_SCREEN_ACCESS',
        actor.id ?? null,
        screen,
        'security',
        {
          severity: ['audit', 'backups', 'outbox', 'staff'].includes(screen.toLowerCase()) ? 'HIGH' : 'MEDIUM',
          attemptedScreen: screen,
        },
        actor
      );
    }

    res.json({
      authenticated: Boolean(actor),
      superAdminVerified: verification.verified,
      expectedSuperAdminEmail: verification.expectedSuperAdminEmail,
      sessionEmail: verification.sessionEmail,
      sessionRole: verification.sessionRole,
      reason: verification.reason,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/security/audit-alert', (req, res) => {
  try {
    const meta = getClientMeta(req);
    const resolved = resolveActor(req);
    const actor: ActorContext = resolved || {
      id: null,
      name: 'Unauthenticated Visitor',
      role: 'anonymous',
      ip: meta.ip,
      ua: meta.ua,
    };

    const verification = verifySessionSuperAdmin(resolved);
    if (verification.verified) {
      res.json({
        alertLogged: false,
        superAdminVerified: true,
        expectedSuperAdminEmail: verification.expectedSuperAdminEmail,
      });
      return;
    }

    const attemptedScreen = String(req.body?.attemptedScreen || 'unknown').trim().slice(0, 120);
    const requiredPermission = req.body?.requiredPermission ? String(req.body.requiredPermission).trim().slice(0, 80) : null;
    const alertType = req.body?.type === 'privilege_escalation' ? 'privilege_escalation' : 'admin_screen_access';
    const reason = req.body?.reason ? String(req.body.reason).trim().slice(0, 160) : verification.reason;

    const action =
      alertType === 'privilege_escalation'
        ? 'SECURITY_ALERT_PRIVILEGE_ESCALATION'
        : 'SECURITY_ALERT_ADMIN_SCREEN_ACCESS';

    auditSecurityAlert(
      action,
      actor.id ?? null,
      attemptedScreen,
      'security',
      {
        severity: alertType === 'privilege_escalation' ? 'CRITICAL' : 'HIGH',
        attemptedScreen,
        requiredPermission,
        alertType,
        reason,
      },
      actor
    );

    res.status(201).json({
      alertLogged: true,
      superAdminVerified: false,
      action,
      expectedSuperAdminEmail: verification.expectedSuperAdminEmail,
      sessionEmail: verification.sessionEmail,
      sessionRole: verification.sessionRole,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// STAFF MANAGEMENT & APPROVAL GOVERNANCE
// ============================================================================
app.get('/api/staff', requirePerm('staff:read'), (req, res) => {
  try {
    const where: string[] = [];
    const params: any[] = [];
    for (const k of ['status', 'role', 'department']) {
      if (typeof req.query[k] === 'string' && req.query[k]) {
        where.push(`${k} = ?`);
        params.push(req.query[k]);
      }
    }
    const sql = `SELECT ${STAFF_PUBLIC_COLS} FROM staff ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC`;
    res.json(queryAll(sql, ...params));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/staff', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
  try {
    const { full_name, email, password, role, department } = req.body || {};
    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanName || !EMAIL_RE.test(cleanEmail) || !VALID_ROLES.includes(role)) {
      res.status(400).json({ error: 'full_name, valid email, and valid role are required' });
      return;
    }
    const pwErr = passwordProblem(password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    if (role === 'admin' && !isSuperAdminEmail(cleanEmail)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        req.actor?.id ?? null,
        cleanEmail,
        'staff',
        { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff' },
        req.actor
      );
      res.status(403).json({ error: `The super-admin role is reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
      return;
    }
    if (role === 'admin' && !isSuperAdminActor(req.actor)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        req.actor?.id ?? null,
        cleanEmail,
        'staff',
        { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff' },
        req.actor
      );
      res.status(403).json({ error: `Only the Super-Admin (${SUPER_ADMIN_EMAIL}) can manage admin access` });
      return;
    }
    if (queryOne('SELECT id FROM staff WHERE email = ?', cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
    const stamp = nowStr();
    const dept = String(department || '').trim() || DEPARTMENT_FOR_ROLE[role];
    const r = execRun(
      `INSERT INTO staff (full_name, email, password_hash, role, requested_position, department, status, verified_at, approved_at, approved_by)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      cleanName,
      cleanEmail,
      hashPassword(password),
      role,
      role,
      dept,
      stamp,
      stamp,
      req.actor!.name
    );
    audit('STAFF_DIRECT_PROVISIONED', r.lastInsertRowid, cleanName, 'staff', { role, department: dept }, req.actor);
    res.status(201).json(staffPublic(r.lastInsertRowid));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/staff/:id', requirePerm('staff:read'), (req, res) => {
  try {
    const sid = Number(req.params.id);
    const u = staffPublic(sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    const overridesRows = queryAll<{ permission: string; allowed: number }>(
      'SELECT permission, allowed FROM permission_overrides WHERE staff_id = ?',
      sid
    );
    const overrides: Record<string, boolean> = {};
    for (const r of overridesRows) {
      overrides[r.permission] = Boolean(r.allowed);
    }
    res.json({
      ...u,
      permission_overrides: overrides,
      permissions: effectivePermissions({ id: sid, role: u.role, email: u.email }),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/staff/:id', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (isSuperAdminEmail(u.email) && !isSuperAdminActor(req.actor)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id' },
        req.actor
      );
      res.status(403).json({ error: 'Cannot modify the protected Super-Admin account' });
      return;
    }
    const changes: Record<string, unknown> = {};
    for (const col of ['full_name', 'department', 'avatar_url'] as const) {
      if (col in (req.body || {})) {
        execRun(`UPDATE staff SET ${col} = ? WHERE id = ?`, req.body[col], sid);
        changes[col] = req.body[col];
      }
    }
    if ('permission_overrides' in (req.body || {})) {
      const overrides = req.body.permission_overrides;
      if (!overrides || typeof overrides !== 'object' || Object.keys(overrides).some((p) => !ALL_PERMISSIONS.includes(p))) {
        res.status(400).json({ error: 'permission_overrides must map valid permissions to booleans' });
        return;
      }
      if (isSuperAdminEmail(u.email)) {
        res.status(403).json({ error: 'Super-Admin permissions cannot be overridden' });
        return;
      }
      if (
        Object.entries(overrides).some(
          ([perm, allowed]) => Boolean(allowed) && (SUPER_ADMIN_ONLY_PERMS as readonly string[]).includes(perm)
        )
      ) {
        auditSecurityAlert(
          'SECURITY_ALERT_PRIVILEGE_ESCALATION',
          sid,
          u.email,
          'staff',
          { severity: 'CRITICAL', attemptedOverrides: overrides, endpoint: 'PUT /api/staff/:id' },
          req.actor
        );
        res.status(403).json({ error: `Super-admin system rights are reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
        return;
      }
      execRun('DELETE FROM permission_overrides WHERE staff_id = ?', sid);
      for (const [perm, allowed] of Object.entries(overrides)) {
        execRun(
          'INSERT INTO permission_overrides (staff_id, permission, allowed) VALUES (?, ?, ?)',
          sid,
          perm,
          allowed ? 1 : 0
        );
      }
      changes.permission_overrides = overrides;
    }
    if (!Object.keys(changes).length) {
      res.status(400).json({ error: 'Nothing to update' });
      return;
    }
    audit('STAFF_PROFILE_EDITED', sid, u.full_name, 'staff', changes, req.actor);
    res.json(staffPublic(sid));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

function approveStaffHandler(req: AuthedRequest, res: Response): void {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (u.status !== 'pending_approval') {
      res.status(400).json({ error: 'Only verified accounts in pending_approval status can be approved' });
      return;
    }
    const role = String(req.body?.role || u.requested_position || '').trim();
    if (!VALID_ROLES.includes(role as any)) {
      res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
      return;
    }
    if (role === 'admin' && !isSuperAdminEmail(u.email)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff/:id/approve' },
        req.actor
      );
      res.status(403).json({ error: `The super-admin role is reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
      return;
    }
    if (role === 'admin' && !isSuperAdminActor(req.actor)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', attemptedRole: 'admin', endpoint: 'POST /api/staff/:id/approve' },
        req.actor
      );
      res.status(403).json({ error: `Only the Super-Admin (${SUPER_ADMIN_EMAIL}) can grant admin role` });
      return;
    }
    const dept = String(req.body?.department || '').trim() || u.department || DEPARTMENT_FOR_ROLE[role];
    execRun(
      `UPDATE staff SET status = 'active', role = ?, department = ?, approved_at = ?, approved_by = ? WHERE id = ?`,
      role,
      dept,
      nowStr(),
      req.actor!.name,
      sid
    );
    sendOutboxEmail(
      u.email,
      'Your Lymbo Ventures staff account is approved',
      'approval_confirmed',
      `Hello ${u.full_name}, your staff account has been approved with role "${role}" (${dept}). You can now sign in.`
    );
    audit('STAFF_APPROVED', sid, u.full_name, 'staff', { assignedRole: role, department: dept }, req.actor);
    res.json(staffPublic(sid));
  } catch (err) {
    handleSqliteError(res, err);
  }
}

function rejectStaffHandler(req: AuthedRequest, res: Response): void {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (isSuperAdminEmail(u.email)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', endpoint: 'POST /api/staff/:id/reject' },
        req.actor
      );
      res.status(403).json({ error: 'The protected Super-Admin account cannot be rejected' });
      return;
    }
    if (u.status !== 'pending_approval' && u.status !== 'pending_verification') {
      res.status(400).json({ error: 'Only pending registrations can be rejected' });
      return;
    }
    const reason = String(req.body?.reason || '').trim();
    if (!reason) {
      res.status(400).json({ error: 'A rejection reason is required' });
      return;
    }
    execRun("UPDATE staff SET status = 'rejected', rejection_reason = ? WHERE id = ?", reason, sid);
    sendOutboxEmail(
      u.email,
      'Your Lymbo Ventures staff application was not approved',
      'application_rejected',
      `Hello ${u.full_name}, your registration could not be approved. Reason: ${reason}`
    );
    audit('STAFF_REJECTED', sid, u.full_name, 'staff', { reason }, req.actor);
    res.json(staffPublic(sid));
  } catch (err) {
    handleSqliteError(res, err);
  }
}

app.post(['/api/staff/:id/approve', '/api/admin/staff/:id/approve'], requirePerm('staff:approve'), approveStaffHandler);
app.post(['/api/staff/:id/reject', '/api/admin/staff/:id/reject'], requirePerm('staff:approve'), rejectStaffHandler);

app.put('/api/staff/:id/role', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (u.id === req.actor!.id) {
      res.status(403).json({ error: 'You cannot change your own role' });
      return;
    }
    if (isSuperAdminEmail(u.email)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id/role' },
        req.actor
      );
      res.status(403).json({ error: 'The protected Super-Admin account role cannot be modified or demoted' });
      return;
    }
    const role = String(req.body?.role || '');
    if (!VALID_ROLES.includes(role as any)) {
      res.status(400).json({ error: `role must be one of: ${VALID_ROLES.join(', ')}` });
      return;
    }
    if (role === 'admin' || u.role === 'admin') {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', attemptedRole: role, endpoint: 'PUT /api/staff/:id/role' },
        req.actor
      );
      res.status(403).json({ error: `Super-admin rights are reserved exclusively for ${SUPER_ADMIN_EMAIL}` });
      return;
    }
    const dept = DEPARTMENT_FOR_ROLE[role] || u.department;
    execRun('UPDATE staff SET role = ?, department = ? WHERE id = ?', role, dept, sid);
    audit('ROLE_UPDATED', sid, u.full_name, 'staff', { from: u.role, to: role }, req.actor);
    res.json(staffPublic(sid));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/staff/:id/status', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (u.id === req.actor!.id) {
      res.status(403).json({ error: 'You cannot suspend or alter your own status' });
      return;
    }
    if (isSuperAdminEmail(u.email)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id/status' },
        req.actor
      );
      res.status(403).json({ error: 'The protected Super-Admin account cannot be suspended' });
      return;
    }
    const nextStatus = String(req.body?.status || '');
    if (!['active', 'suspended'].includes(nextStatus) || !['active', 'suspended'].includes(u.status)) {
      res.status(400).json({ error: 'Only active or suspended accounts can be toggled between active and suspended' });
      return;
    }
    execRun('UPDATE staff SET status = ? WHERE id = ?', nextStatus, sid);
    if (nextStatus === 'suspended') {
      execRun('DELETE FROM sessions WHERE staff_id = ?', sid);
    }
    audit('STATUS_CHANGED', sid, u.full_name, 'staff', { from: u.status, to: nextStatus }, req.actor);
    res.json(staffPublic(sid));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/staff/:id/password', requirePerm('staff:edit'), (req: AuthedRequest, res) => {
  try {
    const sid = Number(req.params.id);
    const u = queryOne<StaffRow>('SELECT * FROM staff WHERE id = ?', sid);
    if (!u) {
      res.status(404).json({ error: 'Staff member not found' });
      return;
    }
    if (isSuperAdminEmail(u.email) && !isSuperAdminActor(req.actor)) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        sid,
        u.email,
        'staff',
        { severity: 'CRITICAL', endpoint: 'PUT /api/staff/:id/password' },
        req.actor
      );
      res.status(403).json({ error: 'Only the Super-Admin can update the Super-Admin password' });
      return;
    }
    const pwErr = passwordProblem(req.body?.password);
    if (pwErr) {
      res.status(400).json({ error: pwErr });
      return;
    }
    execRun(
      'UPDATE staff SET password_hash = ?, failed_logins = 0, locked_until = NULL WHERE id = ?',
      hashPassword(req.body.password),
      sid
    );
    execRun('DELETE FROM sessions WHERE staff_id = ?', sid);
    audit('PASSWORD_RESET_COMPLETED', sid, u.full_name, 'staff', { by: 'administrator' }, req.actor);
    res.json({ message: 'Password reset; staff member must log in again' });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/staff/:id/audit', requireSuperAdmin, (req, res) => {
  try {
    const sid = String(req.params.id);
    const logs = queryAll('SELECT * FROM audit_logs WHERE target_id = ? ORDER BY id DESC LIMIT 200', sid).map((r: any) => ({
      ...r,
      details: r.details ? JSON.parse(r.details) : null,
    }));
    res.json(logs);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/role-permissions', requirePerm('staff:read'), (_req, res) => {
  try {
    res.json(queryAll('SELECT * FROM role_permissions ORDER BY role, permission'));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/email-outbox', requireSuperAdmin, (_req, res) => {
  try {
    res.json(queryAll('SELECT * FROM email_outbox ORDER BY id DESC LIMIT 200'));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// GENERIC CRUD RESOURCES (products, prices, customers, suppliers, expenses,
// lpos, lpo_allocations, shipments, invoices, tickets)
// ============================================================================
interface ResourceSpec {
  table: string;
  cols: string[];
  required: string[];
  family: string;
  auditAction: string;
  allowDelete: boolean;
}

const RESOURCES: Record<string, ResourceSpec> = {
  products: { table: 'products', cols: ['name', 'unit', 'active'], required: ['name'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  prices: { table: 'prices', cols: ['product_id', 'customer_type', 'price', 'effective_from'], required: ['product_id', 'price'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  customers: { table: 'customers', cols: ['name', 'type', 'phone', 'area', 'address'], required: ['name'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  lpos: { table: 'lpos', cols: ['customer_id', 'lpo_number', 'product_id', 'agreed_price', 'note'], required: ['customer_id', 'lpo_number', 'product_id', 'agreed_price'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  lpo_allocations: { table: 'lpo_allocations', cols: ['lpo_id', 'period', 'quantity'], required: ['lpo_id', 'period', 'quantity'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  suppliers: { table: 'suppliers', cols: ['name', 'phone'], required: ['name'], family: 'dispatch', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  shipments: { table: 'shipments', cols: ['tracking_number', 'order_id', 'destination', 'carrier', 'status', 'vehicle_reg', 'driver', 'eta'], required: ['destination'], family: 'dispatch', auditAction: 'SHIPMENT_UPDATED', allowDelete: true },
  expenses: { table: 'expenses', cols: ['category', 'amount', 'spent_on', 'note'], required: ['category', 'amount'], family: 'accounts', auditAction: 'RECORD_MODIFIED', allowDelete: true },
  invoices: { table: 'invoices', cols: ['customer_id', 'order_id', 'total', 'status', 'issue_date', 'due_date', 'items_summary'], required: ['order_id'], family: 'accounts', auditAction: 'INVOICE_MODIFIED', allowDelete: true },
  tickets: { table: 'support_tickets', cols: ['customer_id', 'customer_name', 'subject', 'priority', 'status', 'assigned_to', 'ai_suggested_resolution'], required: ['subject'], family: 'support', auditAction: 'TICKET_MODIFIED', allowDelete: false },
};

function firstLabel(row: any): string | null {
  if (!row || typeof row !== 'object') return null;
  for (const k of ['order_number', 'invoice_number', 'ticket_number', 'tracking_number', 'delivery_note_no', 'lpo_number', 'name', 'full_name', 'subject']) {
    if (row[k]) return String(row[k]);
  }
  return null;
}

for (const [resName, spec] of Object.entries(RESOURCES)) {
  app.get(`/api/${resName}`, requirePerm(`${spec.family}:read`), (req, res) => {
    try {
      if (resName === 'invoices') {
        syncInvoices();
      }
      const where: string[] = [];
      const params: any[] = [];
      for (const [key, val] of Object.entries(req.query)) {
        if ((spec.cols.includes(key) || key === 'id') && typeof val === 'string' && val) {
          where.push(`${key} = ?`);
          params.push(val);
        }
      }
      const sql = `SELECT * FROM ${spec.table} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC`;
      res.json(queryAll(sql, ...params));
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  app.get(`/api/${resName}/:id`, requirePerm(`${spec.family}:read`), (req, res) => {
    try {
      const row = queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, Number(req.params.id));
      if (!row) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.json(row);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  app.post(`/api/${resName}`, requirePerm(`${spec.family}:create`), (req: AuthedRequest, res) => {
    try {
      const data = { ...(req.body || {}) };
      if (resName === 'shipments') {
        data.tracking_number = data.tracking_number || nextNumber('shipments', 'tracking_number', 'LV-TRK-', 4);
      } else if (resName === 'invoices') {
        const order = queryOne<any>('SELECT * FROM orders WHERE id = ?', Number(data.order_id));
        if (!order) {
          res.status(400).json({ error: 'A valid order_id is required' });
          return;
        }
        const items = queryAll<any>(
          'SELECT oi.quantity, oi.unit_price, p.name FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?',
          order.id
        );
        const total = data.total != null ? Number(data.total) : items.reduce((a, i) => a + i.quantity * i.unit_price, 0);
        if (!Number.isFinite(total) || total <= 0) {
          res.status(400).json({ error: 'Invoice total must be above zero' });
          return;
        }
        const summary = data.items_summary || items.map((i) => `${i.quantity} x ${i.name}`).join(', ');
        const year = new Date().getUTCFullYear();
        const invNo = nextNumber('invoices', 'invoice_number', `INV-${year}-`, 4);
        const r = execRun(
          `INSERT INTO invoices (invoice_number, customer_id, order_id, total, issue_date, due_date, items_summary)
           VALUES (?, ?, ?, ?, COALESCE(?, date('now')), COALESCE(?, date('now', '+14 days')), ?)`,
          invNo,
          order.customer_id,
          order.id,
          total,
          data.issue_date ?? null,
          data.due_date ?? null,
          summary
        );
        syncInvoices();
        const created = queryOne('SELECT * FROM invoices WHERE id = ?', r.lastInsertRowid);
        audit('INVOICE_GENERATED', r.lastInsertRowid, invNo, 'invoices', { order_id: order.id, total }, req.actor);
        res.status(201).json(created);
        return;
      } else if (resName === 'tickets') {
        if (!data.subject) {
          res.status(400).json({ error: 'Missing: subject' });
          return;
        }
        if (data.customer_id && !data.customer_name) {
          const cust = queryOne<{ name: string }>('SELECT name FROM customers WHERE id = ?', Number(data.customer_id));
          if (cust) data.customer_name = cust.name;
        }
        const ticketNo = nextNumber('support_tickets', 'ticket_number', 'SUP-', 4);
        const cols = ['customer_id', 'customer_name', 'subject', 'priority', 'status', 'assigned_to', 'ai_suggested_resolution'];
        const present = cols.filter((c) => data[c] !== undefined);
        const fields = ['ticket_number', ...present];
        const values = [ticketNo, ...present.map((c) => data[c])];
        const r = execRun(
          `INSERT INTO support_tickets (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`,
          ...values
        );
        const created = queryOne('SELECT * FROM support_tickets WHERE id = ?', r.lastInsertRowid);
        audit('TICKET_MODIFIED', r.lastInsertRowid, ticketNo, 'tickets', { method: 'POST' }, req.actor);
        res.status(201).json(created);
        return;
      }

      const missing = spec.required.filter((c) => data[c] === undefined || data[c] === null || data[c] === '');
      if (missing.length) {
        res.status(400).json({ error: 'Missing: ' + missing.join(', ') });
        return;
      }
      const fields = spec.cols.filter((c) => data[c] !== undefined);
      const r = execRun(
        `INSERT INTO ${spec.table} (${fields.join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`,
        ...fields.map((f) => data[f])
      );
      const created = queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, r.lastInsertRowid);
      audit(spec.auditAction, r.lastInsertRowid, firstLabel(created), resName, { method: 'POST' }, req.actor);
      res.status(201).json(created);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  app.put(`/api/${resName}/:id`, requirePerm(`${spec.family}:edit`), (req: AuthedRequest, res) => {
    try {
      const rid = Number(req.params.id);
      if (!queryOne(`SELECT id FROM ${spec.table} WHERE id = ?`, rid)) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      if (resName === 'tickets' && req.body?.status === 'Resolved' && !hasPerm(req.actor!, 'support:resolve')) {
        res.status(403).json({ error: 'Forbidden: requires support:resolve permission to resolve tickets' });
        return;
      }
      const fields = spec.cols.filter((c) => req.body && req.body[c] !== undefined);
      if (!fields.length) {
        res.status(400).json({ error: 'Nothing to update' });
        return;
      }
      execRun(
        `UPDATE ${spec.table} SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
        ...fields.map((f) => req.body[f]),
        rid
      );
      if (resName === 'tickets' && req.body?.status !== undefined) {
        const resolvedAt = req.body.status === 'Resolved' ? nowStr() : null;
        execRun('UPDATE support_tickets SET resolved_at = ? WHERE id = ?', resolvedAt, rid);
      }
      const updated = queryOne(`SELECT * FROM ${spec.table} WHERE id = ?`, rid);
      audit(spec.auditAction, rid, firstLabel(updated), resName, { method: 'PUT', fields }, req.actor);
      res.json(updated);
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  if (spec.allowDelete) {
    app.delete(`/api/${resName}/:id`, requirePerm(`${spec.family}:delete`), (req: AuthedRequest, res) => {
      try {
        const rid = Number(req.params.id);
        const r = execRun(`DELETE FROM ${spec.table} WHERE id = ?`, rid);
        if (!r.changes) {
          res.status(404).json({ error: 'Not found' });
          return;
        }
        audit(spec.auditAction, rid, null, resName, { method: 'DELETE' }, req.actor);
        res.status(204).end();
      } catch (err) {
        handleSqliteError(res, err);
      }
    });
  }
}

// ============================================================================
// ORDERS (FULL + BATCH OPERATIONS)
// ============================================================================
app.get('/api/orders', requirePerm('orders:read'), (req, res) => {
  try {
    const filters: Record<string, string | undefined> = {};
    for (const k of ['customer_id', 'status', 'lpo_id', 'source', 'assigned_to']) {
      if (typeof req.query[k] === 'string' && req.query[k]) filters[k] = req.query[k];
    }
    res.json(ordersList(filters));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/orders/:id', requirePerm('orders:read'), (req, res) => {
  try {
    const detail = orderDetail(Number(req.params.id));
    if (!detail) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    res.json(detail);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/orders', requirePerm('orders:create'), (req: AuthedRequest, res) => {
  try {
    const { customer_id, lpo_id, items, order_date, status = 'pending', source = 'portal', assigned_to } = req.body || {};
    const cust = queryOne<any>('SELECT * FROM customers WHERE id = ?', Number(customer_id));
    if (!cust) {
      res.status(400).json({ error: 'A valid customer_id is required' });
      return;
    }
    if (!Array.isArray(items) || !items.length) {
      res.status(400).json({ error: 'items must be a non-empty list of {product_id, quantity}' });
      return;
    }
    let lpo: any = null;
    if (lpo_id) {
      lpo = queryOne('SELECT * FROM lpos WHERE id = ?', Number(lpo_id));
      if (!lpo) {
        res.status(400).json({ error: 'lpo_id not found' });
        return;
      }
    }

    const prepared: Array<{ pid: number; qty: number; price: number }> = [];
    for (const it of items) {
      const pid = Number(it.product_id || 1);
      const qty = Number(it.quantity);
      if (!queryOne('SELECT id FROM products WHERE id = ?', pid)) {
        res.status(400).json({ error: `Unknown product_id ${pid}` });
        return;
      }
      if (!Number.isInteger(qty) || qty <= 0) {
        res.status(400).json({ error: 'quantity must be a positive whole number' });
        return;
      }
      let price = it.unit_price != null ? Number(it.unit_price) : null;
      if (price === null) {
        price = lpo && lpo.product_id === pid ? Number(lpo.agreed_price) : currentPrice(pid, cust.type);
      }
      if (price === null) {
        res.status(400).json({ error: `No price set for product ${pid}` });
        return;
      }
      prepared.push({ pid, qty, price });
    }

    const db = getDb();
    db.exec('BEGIN');
    let orderId = 0;
    try {
      const year = new Date().getUTCFullYear();
      const orderNo = nextNumber('orders', 'order_number', `SO-${year}-`, 3);
      const rep = assigned_to ?? req.actor!.id;
      const oRes = execRun(
        `INSERT INTO orders (order_number, customer_id, lpo_id, assigned_to, order_date, status, source)
         VALUES (?, ?, ?, ?, COALESCE(?, date('now')), ?, ?)`,
        orderNo,
        cust.id,
        lpo ? lpo.id : null,
        rep,
        order_date ?? null,
        status,
        source
      );
      orderId = oRes.lastInsertRowid;
      for (const item of prepared) {
        execRun(
          'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
          orderId,
          item.pid,
          item.qty,
          item.price
        );
      }
      db.exec('COMMIT');
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }

    const detail = orderDetail(orderId);
    audit('ORDER_MODIFIED', orderId, detail?.order_number || null, 'orders', { method: 'POST' }, req.actor);
    res.status(201).json(detail);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/orders/:id', requirePerm('orders:edit'), (req: AuthedRequest, res) => {
  try {
    const oid = Number(req.params.id);
    if (!queryOne('SELECT id FROM orders WHERE id = ?', oid)) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    const fields = ['status', 'assigned_to', 'source'].filter((c) => req.body && req.body[c] !== undefined);
    if (!fields.length) {
      res.status(400).json({ error: 'You can update: status, assigned_to, source' });
      return;
    }
    execRun(
      `UPDATE orders SET ${fields.map((f) => `${f} = ?`).join(', ')} WHERE id = ?`,
      ...fields.map((f) => req.body[f]),
      oid
    );
    const detail = orderDetail(oid);
    audit('ORDER_MODIFIED', oid, detail?.order_number || null, 'orders', { status: detail?.status }, req.actor);
    res.json(detail);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/orders/batch-status', requirePerm('orders:edit'), (req: AuthedRequest, res) => {
  try {
    const { orderIds, status } = req.body || {};
    if (!Array.isArray(orderIds) || !orderIds.length) {
      res.status(400).json({ error: 'orderIds must be a non-empty array' });
      return;
    }
    const allowedStatuses = ['draft', 'pending', 'confirmed', 'processing', 'delivered', 'cancelled'];
    if (!allowedStatuses.includes(status)) {
      res.status(400).json({ error: `status must be one of: ${allowedStatuses.join(', ')}` });
      return;
    }
    const ids = orderIds.map((x: any) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0);
    if (!ids.length) {
      res.status(400).json({ error: 'No valid numeric order IDs provided' });
      return;
    }
    const db = getDb();
    db.exec('BEGIN');
    try {
      for (const id of ids) {
        execRun('UPDATE orders SET status = ? WHERE id = ?', status, id);
      }
      db.exec('COMMIT');
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }
    audit('ORDER_BATCH_UPDATED', ids.join(','), `${ids.length} orders`, 'orders', { status, count: ids.length }, req.actor);
    res.json({ updatedCount: ids.length, status });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.delete('/api/orders/:id', requirePerm('orders:delete'), (req: AuthedRequest, res) => {
  try {
    const oid = Number(req.params.id);
    const existing = queryOne<any>('SELECT * FROM orders WHERE id = ?', oid);
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    for (const table of ['payments', 'deliveries', 'shipments', 'invoices']) {
      if (queryOne(`SELECT 1 AS x FROM ${table} WHERE order_id = ? LIMIT 1`, oid)) {
        res.status(400).json({ error: `Order already has ${table}; set status to 'cancelled' instead` });
        return;
      }
    }
    execRun('DELETE FROM order_items WHERE order_id = ?', oid);
    execRun('DELETE FROM orders WHERE id = ?', oid);
    audit('ORDER_MODIFIED', oid, existing.order_number, 'orders', { method: 'DELETE' }, req.actor);
    res.status(204).end();
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// DELIVERIES, PAYMENTS, STOCK
// ============================================================================
app.get('/api/deliveries', requirePerm('dispatch:read'), (_req, res) => {
  try {
    res.json(
      queryAll(
        `SELECT d.*, o.order_number, c.name AS customer_name
         FROM deliveries d
         JOIN orders o ON o.id = d.order_id
         JOIN customers c ON c.id = o.customer_id
         ORDER BY d.id DESC`
      )
    );
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/deliveries', requirePerm('dispatch:create'), (req: AuthedRequest, res) => {
  try {
    const {
      order_id,
      shipment_id = null,
      delivery_date = null,
      vehicle_reg = null,
      driver = null,
      quantity_delivered,
      received_by = null,
      broken_trays = 0,
      delivery_note_no = null,
      product_id = null,
    } = req.body || {};

    const order = queryOne<any>('SELECT * FROM orders WHERE id = ?', Number(order_id));
    if (!order) {
      res.status(400).json({ error: 'A valid order_id is required' });
      return;
    }
    const qty = Number(quantity_delivered);
    const broken = Number(broken_trays || 0);
    if (!Number.isInteger(qty) || qty <= 0 || !Number.isInteger(broken) || broken < 0) {
      res.status(400).json({ error: 'quantity_delivered must be a positive whole number' });
      return;
    }

    let pid = product_id ? Number(product_id) : null;
    if (!pid) {
      const first = queryOne<{ product_id: number }>('SELECT product_id FROM order_items WHERE order_id = ? LIMIT 1', order.id);
      pid = first?.product_id ?? 1;
    }

    const noteNo = String(delivery_note_no || '').trim() || nextDeliveryNoteNo();
    const db = getDb();
    db.exec('BEGIN');
    let deliveryId = 0;
    try {
      const dRes = execRun(
        `INSERT INTO deliveries (delivery_note_no, order_id, shipment_id, delivery_date, vehicle_reg, driver, quantity_delivered, received_by, broken_trays)
         VALUES (?, ?, ?, COALESCE(?, date('now')), ?, ?, ?, ?, ?)`,
        noteNo,
        order.id,
        shipment_id ? Number(shipment_id) : null,
        delivery_date,
        vehicle_reg,
        driver,
        qty,
        received_by,
        broken
      );
      deliveryId = dRes.lastInsertRowid;

      execRun(
        `INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note)
         VALUES (?, 'sale', ?, COALESCE(?, date('now')), ?)`,
        pid,
        -qty,
        delivery_date,
        `Delivery note ${noteNo}`
      );
      if (broken > 0) {
        execRun(
          `INSERT INTO stock_movements (product_id, movement, quantity, moved_on, note)
           VALUES (?, 'breakage', ?, COALESCE(?, date('now')), ?)`,
          pid,
          -broken,
          delivery_date,
          `Broken on delivery note ${noteNo}`
        );
      }
      execRun("UPDATE orders SET status = 'delivered' WHERE id = ?", order.id);
      if (shipment_id) {
        execRun("UPDATE shipments SET status = 'Delivered' WHERE id = ?", Number(shipment_id));
      } else {
        execRun("UPDATE shipments SET status = 'Delivered' WHERE order_id = ?", order.id);
      }
      db.exec('COMMIT');
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }

    const created = queryOne('SELECT * FROM deliveries WHERE id = ?', deliveryId);
    audit('SHIPMENT_UPDATED', deliveryId, noteNo, 'deliveries', { order_id: order.id, qty, broken }, req.actor);
    res.status(201).json(created);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/payments', requirePerm('accounts:read'), (_req, res) => {
  try {
    res.json(
      queryAll(
        `SELECT p.*, o.order_number, c.name AS customer_name
         FROM payments p
         JOIN orders o ON o.id = p.order_id
         JOIN customers c ON c.id = o.customer_id
         ORDER BY p.id DESC`
      )
    );
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/payments', requirePerm('accounts:create'), (req: AuthedRequest, res) => {
  try {
    const { order_id, amount, method = 'mpesa', mpesa_code = null } = req.body || {};
    if (!queryOne('SELECT id FROM orders WHERE id = ?', Number(order_id))) {
      res.status(400).json({ error: 'A valid order_id is required' });
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      res.status(400).json({ error: 'amount must be a positive number' });
      return;
    }
    const r = execRun(
      'INSERT INTO payments (order_id, amount, method, mpesa_code) VALUES (?, ?, ?, ?)',
      Number(order_id),
      amt,
      method,
      mpesa_code ? String(mpesa_code).trim().toUpperCase() : null
    );
    syncInvoices();
    const created = queryOne('SELECT * FROM payments WHERE id = ?', r.lastInsertRowid);
    audit('PAYMENT_RECORDED', r.lastInsertRowid, String(mpesa_code || `PAY-${r.lastInsertRowid}`), 'payments', { order_id, amount: amt, method }, req.actor);
    res.status(201).json(created);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/stock', requirePerm('dispatch:read'), (_req, res) => {
  try {
    res.json(stockOnHand());
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/stock/movements', requirePerm('dispatch:read'), (_req, res) => {
  try {
    res.json(
      queryAll(
        `SELECT m.*, p.name AS product_name, s.name AS supplier_name
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         LEFT JOIN suppliers s ON s.id = m.supplier_id
         ORDER BY m.id DESC`
      )
    );
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/stock/:kind', requirePerm('dispatch:create'), (req: AuthedRequest, res) => {
  try {
    const kind = String(req.params.kind);
    if (!['purchase', 'breakage', 'adjustment'].includes(kind)) {
      res.status(400).json({ error: 'Stock movement kind must be purchase, breakage, or adjustment' });
      return;
    }
    const { product_id = 1, quantity, unit_cost = null, supplier_id = null, note = null } = req.body || {};
    if (!queryOne('SELECT id FROM products WHERE id = ?', Number(product_id))) {
      res.status(400).json({ error: 'A valid product_id is required' });
      return;
    }
    let qty = Number(quantity);
    if (!Number.isInteger(qty) || qty === 0) {
      res.status(400).json({ error: 'quantity must be a non-zero whole number' });
      return;
    }
    qty = kind === 'purchase' ? Math.abs(qty) : kind === 'breakage' ? -Math.abs(qty) : qty;
    const r = execRun(
      `INSERT INTO stock_movements (product_id, movement, quantity, unit_cost, supplier_id, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      Number(product_id),
      kind,
      qty,
      unit_cost != null ? Number(unit_cost) : null,
      supplier_id ? Number(supplier_id) : null,
      note
    );
    const created = queryOne('SELECT * FROM stock_movements WHERE id = ?', r.lastInsertRowid);
    audit('STOCK_CHANGED', r.lastInsertRowid, kind, 'stock', { quantity: qty, note }, req.actor);
    res.status(201).json(created);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// REPORTS, AUDIT TRAIL, BACKUPS
// ============================================================================
app.get('/api/reports/summary', requirePerm('accounts:read'), (_req, res) => {
  try {
    syncInvoices();
    const sales =
      queryOne<{ v: number }>(
        "SELECT COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS v FROM order_items oi JOIN orders o ON o.id = oi.order_id WHERE o.status != 'cancelled'"
      )?.v || 0;
    const received =
      queryOne<{ v: number }>(
        "SELECT COALESCE(SUM(p.amount), 0) AS v FROM payments p JOIN orders o ON o.id = p.order_id WHERE o.status != 'cancelled'"
      )?.v || 0;
    const purchases =
      queryOne<{ v: number }>("SELECT COALESCE(SUM(quantity * COALESCE(unit_cost, 0)), 0) AS v FROM stock_movements WHERE movement = 'purchase'")?.v || 0;
    const expenses = queryOne<{ v: number }>('SELECT COALESCE(SUM(amount), 0) AS v FROM expenses')?.v || 0;
    const overdue = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM invoices WHERE status = 'Overdue'")?.n || 0;
    const openTickets = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM support_tickets WHERE status != 'Resolved'")?.n || 0;
    const shipmentsInProgress = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM shipments WHERE status != 'Delivered'")?.n || 0;

    res.json({
      sales_billed: sales,
      payments_received: received,
      outstanding: sales - received,
      stock_purchases: purchases,
      expenses,
      cash_position: received - purchases - expenses,
      invoices_overdue: overdue,
      open_tickets: openTickets,
      shipments_in_progress: shipmentsInProgress,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/reports/balances', requirePerm('accounts:read'), (_req, res) => {
  try {
    const out = queryAll<Record<string, any>>(
      `SELECT c.id, c.name, c.type, c.area, c.phone,
         COALESCE((SELECT SUM(oi.quantity * oi.unit_price) FROM orders o
                   JOIN order_items oi ON oi.order_id = o.id
                   WHERE o.customer_id = c.id AND o.status != 'cancelled'), 0) AS billed,
         COALESCE((SELECT SUM(p.amount) FROM orders o
                   JOIN payments p ON p.order_id = o.id
                   WHERE o.customer_id = c.id AND o.status != 'cancelled'), 0) AS paid
       FROM customers c ORDER BY billed DESC`
    );
    res.json(out.map((r) => ({ ...r, owing: Number(r.billed) - Number(r.paid) })));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/reports/lpo', requirePerm('accounts:read'), (_req, res) => {
  try {
    const out = queryAll<Record<string, any>>(
      `SELECT l.id AS lpo_id, l.lpo_number, l.agreed_price, c.name AS customer, a.period, a.quantity AS allocated,
         COALESCE((SELECT SUM(d.quantity_delivered) FROM deliveries d
                   JOIN orders o ON o.id = d.order_id
                   WHERE o.lpo_id = l.id AND substr(d.delivery_date, 1, 7) = a.period), 0) AS delivered
       FROM lpo_allocations a
       JOIN lpos l ON l.id = a.lpo_id
       JOIN customers c ON c.id = l.customer_id
       ORDER BY a.period`
    );
    res.json(out.map((r) => ({ ...r, remaining: Number(r.allocated) - Number(r.delivered) })));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/reports/by-area', requirePerm('accounts:read'), (_req, res) => {
  try {
    res.json(
      queryAll(
        `SELECT COALESCE(c.area, 'Unknown') AS area, COUNT(DISTINCT o.id) AS orders,
                COALESCE(SUM(oi.quantity), 0) AS trays, COALESCE(SUM(oi.quantity * oi.unit_price), 0) AS sales
         FROM customers c
         JOIN orders o ON o.customer_id = c.id
         JOIN order_items oi ON oi.order_id = o.id
         WHERE o.status != 'cancelled'
         GROUP BY c.area ORDER BY sales DESC`
      )
    );
  } catch (err) {
    handleSqliteError(res, err);
  }
});

function queryAuditRows(query: any, limit: number) {
  const where: string[] = [];
  const params: any[] = [];
  for (const col of ['action', 'actor_id', 'resource', 'target_id']) {
    if (typeof query[col] === 'string' && query[col]) {
      where.push(`${col} = ?`);
      params.push(query[col]);
    }
  }
  if (typeof query.since === 'string' && query.since) {
    where.push('logged_at >= ?');
    params.push(query.since);
  }
  const sql = `SELECT * FROM audit_logs ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ?`;
  return queryAll(sql, ...params, limit).map((r: any) => ({
    ...r,
    details: r.details ? JSON.parse(r.details) : null,
  }));
}

app.get('/api/audit-logs', requireSuperAdmin, (req, res) => {
  try {
    const rawLimit = Number(req.query.limit || 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 1000) : 100;
    res.json(queryAuditRows(req.query, limit));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/audit-logs/export', requireSuperAdmin, (req: AuthedRequest, res) => {
  try {
    const rowsOut = queryAuditRows(req.query, 100_000);
    audit('REPORT_EXPORTED', null, 'audit-logs', 'audit', { rows: rowsOut.length }, req.actor);
    res.json(rowsOut);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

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

function formatBackupRow(row: any) {
  if (!row) return null;
  return {
    ...row,
    record_counts: row.record_counts ? JSON.parse(row.record_counts) : null,
  };
}

app.get('/api/backups', requireSuperAdmin, (_req, res) => {
  try {
    const list = queryAll('SELECT * FROM backups ORDER BY id DESC').map(formatBackupRow);
    res.json(list);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/backups', requireSuperAdmin, (req: AuthedRequest, res) => {
  try {
    const data: Record<string, any[]> = {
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
        createdBy: req.actor!.name,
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
      req.actor!.name,
      sizeBytes,
      checksum,
      JSON.stringify(counts)
    );
    audit('BACKUP_CREATED', r.lastInsertRowid, filename, 'backups', { records: counts }, req.actor);
    res.status(201).json(formatBackupRow(queryOne('SELECT * FROM backups WHERE id = ?', r.lastInsertRowid)));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/backups/:id/download', requireSuperAdmin, (req: AuthedRequest, res) => {
  try {
    const bid = Number(req.params.id);
    const row = formatBackupRow(queryOne('SELECT * FROM backups WHERE id = ?', bid));
    if (!row) {
      res.status(404).json({ error: 'Backup not found' });
      return;
    }
    const filePath = path.join(BACKUP_DIR, path.basename(row.filename));
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Backup file missing from server storage' });
      return;
    }
    const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    audit('BACKUP_DOWNLOADED', bid, row.filename, 'backups', null, req.actor);
    res.json(content);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// VITE DEV MIDDLEWARE / PRODUCTION STATIC HOSTING (SPA)
// ============================================================================
async function startServer(): Promise<void> {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`Lymbo Ventures server running on http://${HOST}:${PORT} (today: ${todayStr()})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Lymbo Ventures server:', err);
  process.exit(1);
});
