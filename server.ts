import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cookieParser from 'cookie-parser';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import dotenv from 'dotenv';
import type { NextFunction, Request, Response } from 'express';
import {
  HARDCODED_SUPER_ADMIN,
  initializeSuperAdminDatabase,
  verifySuperAdminLockState,
} from './src/config/superAdminInit.ts';

import {
  ALL_PERMISSIONS,
  BACKUP_DIR,
  CUSTOMER_SESSION_MINUTES,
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
  authenticateCustomerRequest,
  authenticateRequest,
  buildFrontendUserPayload,
  checkOrderDispatchClearance,
  closeDb,
  currentPrice,
  customerOrdersList,
  effectivePermissions,
  execRun,
  generateUniqueCustomerReferralCode,
  getDb,
  getEmailSettingsPublic,
  hasPerm,
  hashPassword,
  isSuperAdminActor,
  isSuperAdminEmail,
  nextDeliveryNoteNo,
  nextNumber,
  normalizeMpesaTransactionCode,
  nowStr,
  orderDetail,
  ordersList,
  passwordProblem,
  queryAll,
  queryOne,
  recordEmailAuditLog,
  recordEmailLog,
  resolveOrderTransportFee,
  sanitizeTestimonialPhotoUrl,
  saveEmailSettingsConfig,
  sendOutboxEmail,
  sha256Hex,
  staffPublic,
  stockOnHand,
  syncInvoices,
  todayStr,
  updateDailySummarySettings,
  verifyPassword,
  verifySessionSuperAdmin,
} from './src/db/lymboSqlite.ts';
import { extractSafeUserPhone, parseKenyanMobilePhone, type PhoneHolderLike } from './src/utils/kenyanPhone.ts';
import {
  buildPaybillConfirmationHtml,
  dispatchEmailMessage,
  getEmailTransportStatus,
  isValidDeliveryEmail,
  resolveConfiguredFromEmail,
  verifySmtpConnection,
  WEBSITE_SENDER_EMAIL,
} from './src/services/emailService.ts';
import {
  compileDailySummaryReport,
  generateDailySummaryPdf,
  sendDailySummaryEmails,
  startDailySummaryScheduler,
} from './src/services/dailySummaryService.ts';
import type {
  ActorContext,
  CatalogSkuPriceRecord,
  CustomerAccountContext,
  PushNotificationRecord,
  PushSubscriptionRecord,
  SeasonalOfferRecord,
  StaffRow,
  TestimonialRecord,
} from './src/db/lymboSqlite.ts';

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
const SESSION_COOKIE = 'lymbo_session';
const CUSTOMER_SESSION_COOKIE = 'lymbo_customer_session';
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface AuthedRequest extends Request {
  actor?: ActorContext;
}

interface CustomerAuthedRequest extends Request {
  customer?: CustomerAccountContext;
}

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

function isHttpsRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || xfProto.split(',').some((p) => p.trim() === 'https');
}

function getSessionCookieOptions(req: Request, maxAge?: number) {
  const https = isHttpsRequest(req);
  const opts: {
    httpOnly: boolean;
    sameSite: 'none' | 'lax';
    secure: boolean;
    partitioned?: boolean;
    path: string;
    maxAge?: number;
  } = {
    httpOnly: true,
    sameSite: https ? 'none' : 'lax',
    secure: https,
    path: '/',
  };
  if (https) {
    opts.partitioned = true;
  }
  if (typeof maxAge === 'number') {
    opts.maxAge = maxAge;
  }
  return opts;
}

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

app.use(cookieParser());
app.use(express.json({ limit: '10mb' }));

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

function extractForwardedForIp(forwardedHeader: string | string[] | undefined): string | null {
  const raw = Array.isArray(forwardedHeader) ? forwardedHeader[0] : forwardedHeader;
  if (!raw || typeof raw !== 'string') return null;
  const firstEntry = raw.split(',')[0] || '';
  const match = firstEntry.match(/(?:^|;\s*)for=("[^"]+"|[^;,\s]+)/i);
  if (!match) return null;
  let token = match[1].replace(/^"|"$/g, '').trim();
  if (!token || token.toLowerCase() === 'unknown' || token.startsWith('_')) return null;
  if (token.startsWith('[')) {
    const closeIdx = token.indexOf(']');
    if (closeIdx > 1) token = token.slice(1, closeIdx);
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(token)) {
    token = token.replace(/:\d+$/, '');
  }
  return token || null;
}

function resolveClientIp(req: Request): string {
  const forwardedIp = extractForwardedForIp(req.headers.forwarded);
  if (forwardedIp) return forwardedIp;
  const xff = req.headers['x-forwarded-for'];
  const xffFirst = typeof xff === 'string' ? xff.split(',')[0].trim() : '';
  return xffFirst || req.ip || req.socket.remoteAddress || '127.0.0.1';
}

const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(resolveClientIp(req)),
  message: { error: 'Too many authentication requests from this IP. Please try again shortly.' },
});

function getClientMeta(req: Request): { ip: string; ua: string } {
  const ip = resolveClientIp(req) || 'unknown';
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

function resolveCustomer(req: Request): CustomerAccountContext | null {
  const headerToken =
    typeof req.headers['x-customer-token'] === 'string' ? req.headers['x-customer-token'] : undefined;
  const cookieToken =
    typeof req.cookies?.[CUSTOMER_SESSION_COOKIE] === 'string'
      ? req.cookies[CUSTOMER_SESSION_COOKIE]
      : undefined;
  return authenticateCustomerRequest(headerToken, cookieToken);
}

function requireCustomerAuth(req: CustomerAuthedRequest, res: Response, next: NextFunction): void {
  const customer = resolveCustomer(req);
  if (!customer) {
    res.status(401).json({ error: 'Please sign in to your customer account to view your order history' });
    return;
  }
  req.customer = customer;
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

function requireAnyPerm(perms: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const actor = resolveActor(req);
    if (!actor) {
      res.status(401).json({ error: 'Log in first (Authorization: Bearer <token> or session cookie)' });
      return;
    }
    req.actor = actor;
    if (!perms.some((p) => hasPerm(actor, p))) {
      auditSecurityAlert(
        'SECURITY_ALERT_PRIVILEGE_ESCALATION',
        actor.id ?? null,
        req.originalUrl,
        'security',
        { severity: 'HIGH', requiredPermission: perms.join('|'), endpoint: req.originalUrl, method: req.method },
        actor
      );
      res.status(403).json({ error: `Forbidden: requires one of [${perms.join(', ')}]` });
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

function adminConfigGuard(req: AuthedRequest, res: Response, next: NextFunction): void {
  const actor = resolveActor(req);
  const meta = getClientMeta(req);
  const verification = verifySessionSuperAdmin(actor);

  if (!actor || !verification.verified || !isSuperAdminActor(actor)) {
    const alertActor: ActorContext = actor || {
      id: null,
      name: 'Unauthenticated Visitor',
      role: 'anonymous',
      ip: meta.ip,
      ua: meta.ua,
    };

    auditSecurityAlert(
      actor ? 'SECURITY_ALERT_PRIVILEGE_ESCALATION' : 'SECURITY_ALERT_ADMIN_SCREEN_ACCESS',
      actor?.id ?? null,
      req.originalUrl,
      'admin_config',
      {
        severity: 'CRITICAL',
        alertCategory: 'UNAUTHORIZED_ADMIN_CONFIG_ACCESS',
        attemptedPath: req.originalUrl,
        method: req.method,
        reason: verification.reason || 'unauthorized_admin_config_access',
        lockedToEmail: SUPER_ADMIN_EMAIL,
      },
      alertActor
    );

    res.status(actor ? 403 : 401).json({
      error: `Security Alert: Unauthorized attempt to access ${req.originalUrl} has been logged to the audit trail. Super-admin privileges, audit log access, and system management rights are locked exclusively to ${SUPER_ADMIN_EMAIL}.`,
      alertLogged: true,
      superAdminEmail: SUPER_ADMIN_EMAIL,
    });
    return;
  }

  req.actor = actor;
  next();
}

function setSessionCookie(req: Request, res: Response, token: string): void {
  res.cookie(SESSION_COOKIE, token, getSessionCookieOptions(req, SESSION_MINUTES * 60 * 1000));
}

function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, getSessionCookieOptions(req));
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
function getLiveCatalogPricingPayload() {
  const retailPrice = currentPrice(1, 'retail') ?? 500;
  const institutionPrice = currentPrice(1, 'institution') ?? 650;
  const skuRows = queryAll<CatalogSkuPriceRecord>(
    'SELECT sku_id, label, unit_label, price_kes, updated_by, updated_at FROM catalog_sku_prices ORDER BY rowid ASC'
  );
  const skuPrices: Record<string, number> = {
    'grade-a-retail-tray': retailPrice,
    'jumbo-lpo-tray': institutionPrice,
    'kienyeji-free-range': Math.round(retailPrice * 1.4),
    'bulk-12-tray-crate': retailPrice * 12,
    'plastic-empty-trays-60': 6000,
    'pulp-carrier-trays': 3000,
    'corrugated-egg-cartons': 1850,
  };
  for (const r of skuRows) {
    skuPrices[r.sku_id] = Number(r.price_kes);
  }
  skuPrices['grade-a-retail-tray'] = retailPrice;
  skuPrices['jumbo-lpo-tray'] = institutionPrice;

  return {
    retailPrice,
    institutionPrice,
    skuPrices,
    skuItems: skuRows.map((r) => ({
      skuId: r.sku_id,
      label: r.label,
      unitLabel: r.unit_label,
      priceKes:
        r.sku_id === 'grade-a-retail-tray'
          ? retailPrice
          : r.sku_id === 'jumbo-lpo-tray'
          ? institutionPrice
          : Number(r.price_kes),
      updatedBy: r.updated_by,
      updatedAt: r.updated_at,
    })),
  };
}

app.get('/api/public/catalog', (_req, res) => {
  try {
    const products = queryAll('SELECT * FROM products WHERE active = 1 ORDER BY id');
    const livePricing = getLiveCatalogPricingPayload();
    const stock = stockOnHand();
    const primaryStock = Math.max(0, Number(stock.find((s) => s.product_id === 1)?.in_stock ?? 0));

    const skuStock: Record<string, number> = {
      'grade-a-retail-tray': primaryStock,
      'jumbo-lpo-tray': Math.max(0, primaryStock - 40),
      'kienyeji-free-range': Math.min(18, Math.max(0, Math.floor(primaryStock / 12))),
      'bulk-12-tray-crate': Math.floor(primaryStock / 12),
      'plastic-empty-trays-60': 42,
      'pulp-carrier-trays': 8,
      'corrugated-egg-cartons': 0,
    };

    res.json({
      products,
      pricing: {
        retail: livePricing.retailPrice,
        institution: livePricing.institutionPrice,
      },
      skuPrices: livePricing.skuPrices,
      stockTrays: primaryStock,
      skuStock,
      deliveryAreas: MOMBASA_DELIVERY_AREAS,
      business: {
        name: 'Lymbo Ventures General Supplies',
        city: 'Mombasa, Kenya',
        whatsappNumber: '254727811266',
        whatsappDisplay: '0727 811 266',
        phoneDisplay: '+254 727 811 266',
        email: WEBSITE_SENDER_EMAIL,
        mpesaPaybill: null,
        mpesaAccount: null,
        paybillVisibleOnApproval: true,
        mpesaAccountName: 'Lymbo Ventures Ltd',
        hours: 'Mon-Sat: 7:00 AM - 6:30 PM | Sun: 8:00 AM - 2:00 PM',
      },
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/stock-alerts', authRateLimiter, (req, res) => {
  try {
    const { product_id, product_name, contact } = req.body || {};
    const productId = String(product_id || '').trim().slice(0, 64);
    const productName = String(product_name || '').trim().slice(0, 120);
    const rawContact = String(contact || '').trim().slice(0, 120);

    if (!productId || !productName) {
      res.status(400).json({ error: 'Product identifier and name are required for stock alerts' });
      return;
    }

    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawContact);
    const phoneDigits = rawContact.replace(/[^0-9]/g, '');
    const isPhone = phoneDigits.length >= 9 && phoneDigits.length <= 15 && !rawContact.includes('@');

    if (!isEmail && !isPhone) {
      res.status(400).json({
        error: 'Enter a valid WhatsApp phone number (+254 7XX XXX XXX) or email address',
      });
      return;
    }

    const channel: 'email' | 'whatsapp' = isEmail ? 'email' : 'whatsapp';
    const normalizedContact = isEmail ? rawContact.toLowerCase() : rawContact;
    const stamp = nowStr();

    execRun(
      `INSERT INTO stock_alerts (product_id, product_name, contact, channel, created_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(product_id, contact) DO UPDATE SET
         product_name = excluded.product_name,
         channel = excluded.channel,
         created_at = excluded.created_at`,
      productId,
      productName,
      normalizedContact,
      channel,
      stamp
    );

    res.status(201).json({
      subscribed: true,
      productId,
      productName,
      contact: normalizedContact,
      channel,
      createdAt: stamp,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// PRICE DROP WHATSAPP ALERTS
// ============================================================================
const PRICE_DROP_SKU_LABELS: Record<string, string> = {
  'all-eggs': 'All Mombasa Egg Trays',
  'grade-a-retail-tray': 'Grade A Farm Egg Tray (30 Eggs)',
  'jumbo-lpo-tray': 'Extra-Large Hotel & School Tray (30s)',
  'kienyeji-free-range': 'Kienyeji Free-Range Egg Tray (30s)',
  'bulk-12-tray-crate': '12-Tray Cushioned Fleet Pack (360 Eggs)',
};

app.post('/api/public/price-drop-alerts', authRateLimiter, (req, res) => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const rawPhoneInput = body?.phone ?? extractSafeUserPhone(body?.user as PhoneHolderLike | null | undefined);
    const requestedSku = body?.skuId ?? body?.sku_id ?? 'all-eggs';
    const requestedMinDrop = body?.minDropKes ?? body?.min_drop_kes ?? 20;

    const parsedPhone = parseKenyanMobilePhone(rawPhoneInput);
    if (!parsedPhone.valid) {
      res.status(400).json({ error: parsedPhone.error });
      return;
    }

    const cleanSku = Object.prototype.hasOwnProperty.call(PRICE_DROP_SKU_LABELS, String(requestedSku))
      ? String(requestedSku)
      : 'all-eggs';
    const rawThreshold = Number(requestedMinDrop);
    const cleanMinDrop =
      Number.isFinite(rawThreshold) && rawThreshold >= 10 && rawThreshold <= 2000
        ? Math.round(rawThreshold)
        : 20;
    const stamp = nowStr();

    execRun(
      `INSERT INTO price_drop_alerts (phone, normalized_phone, sku_id, min_drop_kes, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)
       ON CONFLICT(normalized_phone, sku_id) DO UPDATE SET
         phone = excluded.phone,
         min_drop_kes = excluded.min_drop_kes,
         is_active = 1,
         updated_at = excluded.updated_at`,
      parsedPhone.e164,
      parsedPhone.whatsappDigits,
      cleanSku,
      cleanMinDrop,
      stamp,
      stamp
    );

    const activeCount =
      queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM price_drop_alerts WHERE is_active = 1')?.cnt ?? 1;

    const liveCatalog = getLiveCatalogPricingPayload();
    const baselinePriceKes =
      cleanSku === 'all-eggs'
        ? liveCatalog.retailPrice
        : Number(liveCatalog.skuPrices[cleanSku] ?? liveCatalog.retailPrice);
    const skuLabel = PRICE_DROP_SKU_LABELS[cleanSku];

    res.status(201).json({
      ok: true,
      subscribed: true,
      message: `WhatsApp price-drop alerts enabled for ${parsedPhone.e164}.`,
      phone: parsedPhone.e164,
      normalizedPhone: parsedPhone.whatsappDigits,
      skuId: cleanSku,
      skuLabel,
      minDropKes: cleanMinDrop,
      baselinePriceKes,
      activeSubscribers: activeCount,
      updatedAt: stamp,
      subscription: {
        phone: parsedPhone.e164,
        normalizedPhone: parsedPhone.whatsappDigits,
        skuId: cleanSku,
        skuName: skuLabel,
        minDropKes: cleanMinDrop,
        baselinePriceKes,
      },
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// REAL-TIME BROWSER PUSH NOTIFICATIONS (SSE + SUBSCRIPTIONS + STOCK HOOKS)
// ============================================================================
const EGG_GRADE_CATALOG_LABELS: Record<string, string> = {
  'grade-a-retail-tray': 'Grade A Farm Egg Tray (30 Eggs)',
  'jumbo-lpo-tray': 'Extra-Large Hotel & School Tray (30s)',
  'kienyeji-free-range': 'Kienyeji Free-Range Egg Tray (30s)',
  'bulk-12-tray-crate': '12-Tray Cushioned Fleet Pack (360 Eggs)',
  'all-eggs': 'All Mombasa Egg Grades',
};

const VALID_PUSH_EGG_GRADES = new Set(Object.keys(EGG_GRADE_CATALOG_LABELS));
const pushSseClients = new Set<Response>();

function safeJsonStringArray(raw: string | null | undefined, fallback: string[]): string[] {
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    return Array.isArray(parsed) ? parsed.map((v) => String(v)) : fallback;
  } catch {
    return fallback;
  }
}

function formatPushSubscriptionRow(row: PushSubscriptionRecord) {
  return {
    id: row.id,
    clientToken: row.client_token,
    eggGrades: safeJsonStringArray(row.egg_grades_json, ['grade-a-retail-tray']),
    alertTypes: safeJsonStringArray(row.alert_types_json, ['restock', 'flash_sale']),
    permissionState: row.permission_state,
    isActive: Number(row.is_active || 0) === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function formatPushNotificationRow(row: PushNotificationRecord) {
  return {
    id: row.id,
    eventType: row.event_type,
    productId: row.product_id,
    productName: row.product_name,
    title: row.title,
    body: row.body,
    promoCode: row.promo_code,
    discountNote: row.discount_note,
    stockTrays: row.stock_trays != null ? Number(row.stock_trays) : null,
    triggeredBy: row.triggered_by,
    createdAt: row.created_at,
  };
}

function createAndBroadcastPushNotification(params: {
  eventType: 'restock' | 'flash_sale';
  productId: string;
  productName?: string;
  title: string;
  body: string;
  promoCode?: string | null;
  discountNote?: string | null;
  stockTrays?: number | null;
  triggeredBy?: string | null;
}) {
  const cleanProductId = VALID_PUSH_EGG_GRADES.has(params.productId)
    ? params.productId
    : 'grade-a-retail-tray';
  const cleanProductName = String(
    params.productName || EGG_GRADE_CATALOG_LABELS[cleanProductId] || 'Grade A Farm Egg Tray (30 Eggs)'
  )
    .trim()
    .slice(0, 140);
  const stamp = nowStr();

  const res = execRun(
    `INSERT INTO push_notifications (
       event_type, product_id, product_name, title, body,
       promo_code, discount_note, stock_trays, triggered_by, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    params.eventType,
    cleanProductId,
    cleanProductName,
    String(params.title || 'Lymbo Ventures Alert').trim().slice(0, 140),
    String(params.body || '').trim().slice(0, 320),
    params.promoCode ? String(params.promoCode).trim().toUpperCase().slice(0, 32) : null,
    params.discountNote ? String(params.discountNote).trim().slice(0, 80) : null,
    params.stockTrays != null && Number.isFinite(Number(params.stockTrays))
      ? Number(params.stockTrays)
      : null,
    params.triggeredBy ? String(params.triggeredBy).trim().slice(0, 100) : 'Stock Operations',
    stamp
  );

  const row = queryOne<PushNotificationRecord>(
    'SELECT * FROM push_notifications WHERE id = ?',
    res.lastInsertRowid
  );
  if (!row) return null;

  const formatted = formatPushNotificationRow(row);
  const ssePayload = `event: notification\ndata: ${JSON.stringify(formatted)}\n\n`;
  for (const client of pushSseClients) {
    try {
      client.write(ssePayload);
    } catch {
      pushSseClients.delete(client);
    }
  }
  return formatted;
}

function broadcastPricingUpdateEvent(payload: {
  retailPrice: number;
  institutionPrice: number;
  skuPrices: Record<string, number>;
  priceDrops?: Array<{
    skuId: string;
    skuLabel: string;
    oldPrice: number;
    newPrice: number;
    dropKes: number;
    dropPct: number;
    subscriberCount: number;
  }>;
}) {
  const ssePayload = `event: pricing_updated\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of pushSseClients) {
    try {
      client.write(ssePayload);
    } catch {
      pushSseClients.delete(client);
    }
  }
}

app.get('/api/public/push-stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  pushSseClients.add(res);

  const recentRows = queryAll<PushNotificationRecord>(
    'SELECT * FROM push_notifications ORDER BY id DESC LIMIT 12'
  );
  const recent = recentRows.map(formatPushNotificationRow);
  res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, recent })}\n\n`);

  const heartbeat = setInterval(() => {
    try {
      res.write(': keep-alive\n\n');
    } catch {
      clearInterval(heartbeat);
      pushSseClients.delete(res);
    }
  }, 25_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    pushSseClients.delete(res);
  });
});

app.get('/api/public/push-notifications', (_req, res) => {
  try {
    const rows = queryAll<PushNotificationRecord>(
      'SELECT * FROM push_notifications ORDER BY id DESC LIMIT 20'
    );
    res.json({ notifications: rows.map(formatPushNotificationRow) });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/public/push-subscriptions', (req, res) => {
  try {
    const clientToken = String(req.query.clientToken || '').trim().slice(0, 96);
    const subRow =
      clientToken.length >= 8
        ? queryOne<PushSubscriptionRecord>(
            'SELECT * FROM push_subscriptions WHERE client_token = ?',
            clientToken
          )
        : null;
    const recentRows = queryAll<PushNotificationRecord>(
      'SELECT * FROM push_notifications ORDER BY id DESC LIMIT 15'
    );
    const activeCount =
      queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM push_subscriptions WHERE is_active = 1')
        ?.cnt ?? 0;

    res.json({
      subscription: subRow ? formatPushSubscriptionRow(subRow) : null,
      activeSubscribers: activeCount,
      recentNotifications: recentRows.map(formatPushNotificationRow),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/push-subscriptions', authRateLimiter, (req, res) => {
  try {
    const {
      clientToken,
      eggGrades,
      alertTypes,
      permissionState = 'default',
      isActive = true,
    } = req.body || {};

    const cleanToken = String(clientToken || '').trim().slice(0, 96);
    if (!cleanToken || cleanToken.length < 8 || !/^[a-zA-Z0-9_-]+$/.test(cleanToken)) {
      res.status(400).json({ error: 'A valid browser subscription token is required' });
      return;
    }

    const cleanGrades = Array.isArray(eggGrades)
      ? Array.from(
          new Set(
            eggGrades
              .map((g) => String(g || '').trim())
              .filter((g) => VALID_PUSH_EGG_GRADES.has(g))
          )
        )
      : [];

    if (Boolean(isActive) && cleanGrades.length === 0) {
      res.status(400).json({ error: 'Select at least one egg grade for push alerts' });
      return;
    }

    const cleanAlertTypes = Array.isArray(alertTypes)
      ? Array.from(
          new Set(
            alertTypes
              .map((t) => String(t || '').trim())
              .filter((t) => t === 'restock' || t === 'flash_sale')
          )
        )
      : ['restock', 'flash_sale'];

    const normalizedAlertTypes =
      cleanAlertTypes.length > 0 ? cleanAlertTypes : ['restock', 'flash_sale'];
    const cleanPerm = ['granted', 'denied', 'default', 'unsupported'].includes(
      String(permissionState)
    )
      ? String(permissionState)
      : 'default';
    const activeInt = Boolean(isActive) ? 1 : 0;
    const stamp = nowStr();

    execRun(
      `INSERT INTO push_subscriptions (
         client_token, egg_grades_json, alert_types_json, permission_state, is_active, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(client_token) DO UPDATE SET
         egg_grades_json = excluded.egg_grades_json,
         alert_types_json = excluded.alert_types_json,
         permission_state = excluded.permission_state,
         is_active = excluded.is_active,
         updated_at = excluded.updated_at`,
      cleanToken,
      JSON.stringify(cleanGrades),
      JSON.stringify(normalizedAlertTypes),
      cleanPerm,
      activeInt,
      stamp,
      stamp
    );

    const saved = queryOne<PushSubscriptionRecord>(
      'SELECT * FROM push_subscriptions WHERE client_token = ?',
      cleanToken
    );

    res.status(201).json({
      subscription: saved ? formatPushSubscriptionRow(saved) : null,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.delete('/api/public/push-subscriptions/:clientToken', (req, res) => {
  try {
    const cleanToken = String(req.params.clientToken || '').trim().slice(0, 96);
    if (!cleanToken) {
      res.status(400).json({ error: 'Subscription token required' });
      return;
    }
    execRun(
      'UPDATE push_subscriptions SET is_active = 0, updated_at = ? WHERE client_token = ?',
      nowStr(),
      cleanToken
    );
    res.json({ unsubscribed: true, clientToken: cleanToken });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

function maskPublicPhone(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.length <= 4) return '****';
  return `${s.slice(0, 4)}****${s.slice(-3)}`;
}

app.get('/api/public/orders', authRateLimiter, (req, res) => {
  try {
    const phone = String(req.query.phone || '').replace(/[^0-9]/g, '');
    const ref = String(req.query.ref || '').trim().toUpperCase();

    if (!phone && !ref) {
      res.status(400).json({ error: 'Provide phone or ref query parameter to look up orders' });
      return;
    }

    if (!ref && phone.length < 9) {
      res.status(400).json({ error: 'Provide a full Kenyan mobile number (at least 9 digits) or exact order reference' });
      return;
    }

    let sql = `
      SELECT o.id, o.order_number, o.order_date, o.status, o.source, o.approved_at,
             o.transport_fee, o.mpesa_transaction_code, o.mpesa_code_shared_via, o.mpesa_code_submitted_at,
             o.payment_verified_at, o.payment_verified_by,
             c.name AS customer_name, c.phone AS customer_phone, c.area, c.address, c.type AS customer_type,
             COALESCE((SELECT SUM(quantity) FROM order_items WHERE order_id = o.id), 0) AS trays,
             COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS eggs_subtotal,
             COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid,
             (SELECT mpesa_code FROM payments WHERE order_id = o.id AND mpesa_code IS NOT NULL AND TRIM(mpesa_code) != '' ORDER BY id DESC LIMIT 1) AS payment_mpesa_code,
             (SELECT tracking_number FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS tracking_number,
             (SELECT status FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS shipment_status,
             (SELECT eta FROM shipments WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS shipment_eta,
             (SELECT delivery_note_no FROM deliveries WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS delivery_note_no,
             (SELECT delivery_date FROM deliveries WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS delivery_date,
             (SELECT invoice_number FROM invoices WHERE order_id = o.id ORDER BY id DESC LIMIT 1) AS invoice_number
      FROM orders o
      JOIN customers c ON c.id = o.customer_id
    `;

    const params: any[] = [];
    if (ref) {
      sql += `
        WHERE UPPER(o.order_number) = ?
           OR EXISTS (SELECT 1 FROM shipments s WHERE s.order_id = o.id AND UPPER(s.tracking_number) = ?)
           OR EXISTS (SELECT 1 FROM invoices i WHERE i.order_id = o.id AND UPPER(i.invoice_number) = ?)
      `;
      params.push(ref, ref, ref);
    } else {
      const tail = phone.slice(-9);
      sql += " WHERE REPLACE(REPLACE(COALESCE(c.phone,''), '+', ''), ' ', '') LIKE ?";
      params.push(`%${tail}%`);
    }

    sql += ' ORDER BY o.id DESC LIMIT 20';
    const list = queryAll<Record<string, any>>(sql, ...params).map((r) => {
      const areaMeta = MOMBASA_DELIVERY_AREAS.find(
        (a) => a.area.toLowerCase() === String(r.area || '').toLowerCase()
      );
      const eggsSubtotal = Number(r.eggs_subtotal || 0);
      const transportFee = resolveOrderTransportFee(r.transport_fee, r.area);
      const totalBill = eggsSubtotal + transportFee;
      const statusLower = String(r.status || '').toLowerCase();
      const paymentUnlocked =
        Boolean(r.approved_at) ||
        ['approved', 'confirmed', 'processing', 'delivered'].includes(statusLower);
      const resolvedMpesa =
        (r.mpesa_transaction_code && String(r.mpesa_transaction_code).trim()) ||
        (r.payment_mpesa_code && String(r.payment_mpesa_code).trim()) ||
        null;
      const dispatchCleared =
        paymentUnlocked &&
        statusLower !== 'cancelled' &&
        (Boolean(resolvedMpesa) || Boolean(r.payment_verified_at));

      return {
        ...r,
        customer_phone: maskPublicPhone(r.customer_phone),
        eggs_subtotal: eggsSubtotal,
        transport_fee: transportFee,
        delivery_fee: areaMeta?.fee ?? transportFee,
        total: totalBill,
        balance: totalBill - Number(r.paid || 0),
        mpesa_transaction_code: resolvedMpesa,
        dispatch_cleared: dispatchCleared,
        paybill_number: paymentUnlocked ? '625625' : null,
        account_number: paymentUnlocked ? '20159160' : null,
        payment_instructions_unlocked: paymentUnlocked,
      };
    });

    res.json({ orders: list });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/orders/mpesa-code', authRateLimiter, (req, res) => {
  try {
    const orderNumber = String(req.body?.order_number || '').trim().toUpperCase();
    const rawCode = req.body?.mpesa_code;
    const sharedViaRaw = String(req.body?.shared_via || 'portal').trim().toLowerCase();
    const sharedVia = sharedViaRaw === 'whatsapp' ? 'whatsapp' : 'portal';

    if (!orderNumber) {
      res.status(400).json({ error: 'Order number is required (e.g. SO-2026-003)' });
      return;
    }

    const mpesaCode = normalizeMpesaTransactionCode(rawCode);
    if (!mpesaCode) {
      res.status(400).json({
        error: 'Enter a valid M-Pesa transaction code (8-16 letters/numbers, e.g. UJK92817XP)',
      });
      return;
    }

    const row = queryOne<{
      id: number;
      order_number: string;
      status: string;
      approved_at: string | null;
      customer_id: number;
      customer_name: string;
      customer_phone: string | null;
      customer_area: string | null;
      transport_fee: number | null;
      eggs_subtotal: number;
      paid_amount: number;
    }>(
      `SELECT o.id, o.order_number, o.status, o.approved_at, o.customer_id, o.transport_fee,
              c.name AS customer_name, c.phone AS customer_phone, c.area AS customer_area,
              COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS eggs_subtotal,
              COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid_amount
       FROM orders o
       JOIN customers c ON c.id = o.customer_id
       WHERE UPPER(o.order_number) = ?`,
      orderNumber
    );

    if (!row) {
      res.status(404).json({ error: `Order ${orderNumber} not found` });
      return;
    }

    const statusLower = String(row.status || '').toLowerCase();
    if (statusLower === 'cancelled') {
      res.status(400).json({ error: `Order ${row.order_number} is cancelled.` });
      return;
    }
    const isApproved =
      Boolean(row.approved_at) ||
      ['approved', 'confirmed', 'processing', 'delivered'].includes(statusLower);
    if (!isApproved) {
      res.status(400).json({
        error: `Order ${row.order_number} is still awaiting admin approval before Paybill payment & M-Pesa code submission.`,
      });
      return;
    }

    const stamp = nowStr();
    execRun(
      `UPDATE orders
       SET mpesa_transaction_code = ?,
           mpesa_code_shared_via = ?,
           mpesa_code_submitted_at = ?
       WHERE id = ?`,
      mpesaCode,
      sharedVia,
      stamp,
      row.id
    );

    const meta = getClientMeta(req);
    audit(
      'CLIENT_MPESA_CODE_SHARED',
      row.id,
      row.order_number,
      'orders',
      {
        orderNumber: row.order_number,
        mpesaCode,
        sharedVia,
        customerName: row.customer_name,
      },
      { id: null, name: row.customer_name, role: 'customer', ip: meta.ip, ua: meta.ua }
    );

    const eggsSubtotal = Number(row.eggs_subtotal || 0);
    const transportFee = resolveOrderTransportFee(row.transport_fee, row.customer_area);
    const totalBill = eggsSubtotal + transportFee;
    const balance = Math.max(0, totalBill - Number(row.paid_amount || 0));

    const waMessage = `Hello Lymbo Ventures, I have paid KES ${balance.toLocaleString()} (Eggs + Transport) for Order ${row.order_number} via Paybill 625625 (Acct 20159160). My M-Pesa Transaction Code is: ${mpesaCode}`;
    const whatsappUrl = `https://wa.me/254727811266?text=${encodeURIComponent(waMessage)}`;

    res.json({
      ok: true,
      order_id: row.id,
      order_number: row.order_number,
      mpesa_transaction_code: mpesaCode,
      mpesa_code_shared_via: sharedVia,
      mpesa_code_submitted_at: stamp,
      eggs_subtotal: eggsSubtotal,
      transport_fee: transportFee,
      total: totalBill,
      balance,
      dispatch_cleared: true,
      whatsappUrl,
      message: `M-Pesa code ${mpesaCode} recorded for Order ${row.order_number}. Dispatch clearance is now unlocked for admin & dispatch confirmation.`,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/orders', authRateLimiter, (req, res) => {
  try {
    const {
      customer_name,
      customer_phone,
      customer_email = '',
      customer_type = 'retail',
      area = 'Nyali',
      address = '',
      quantity,
      payment_method = 'mpesa',
      notes = '',
    } = req.body || {};

    const cleanName = String(customer_name || '').trim();
    const cleanPhone = String(customer_phone || '').trim();
    const rawOrderEmail = String(customer_email || '').trim().toLowerCase();
    const qty = Number(quantity);
    const cType = customer_type === 'institution' ? 'institution' : 'retail';

    if (!cleanName || !cleanPhone) {
      res.status(400).json({ error: 'Customer name and phone number are required' });
      return;
    }
    if (rawOrderEmail && !EMAIL_RE.test(rawOrderEmail)) {
      res.status(400).json({ error: 'Provide a valid email address or leave email blank' });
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
      const signedCustomer = resolveCustomer(req);
      const digits = cleanPhone.replace(/[^0-9]/g, '');
      const tail = digits.length >= 9 ? digits.slice(-9) : digits;
      let existingCust = signedCustomer
        ? { id: signedCustomer.customerId }
        : tail
        ? queryOne<{ id: number }>(
            "SELECT id FROM customers WHERE REPLACE(REPLACE(COALESCE(phone,''), '+', ''), ' ', '') LIKE ? LIMIT 1",
            `%${tail}%`
          )
        : null;

      let resolvedOrderEmail: string | null = rawOrderEmail || signedCustomer?.email || null;

      let customerId: number;
      if (existingCust) {
        customerId = existingCust.id;
        execRun(
          'UPDATE customers SET name = ?, area = ?, address = ?, type = ?, email = COALESCE(NULLIF(?, \'\'), email) WHERE id = ?',
          cleanName,
          areaName,
          String(address || '').trim() || areaName,
          cType,
          resolvedOrderEmail || '',
          customerId
        );
        if (!resolvedOrderEmail) {
          const linkedAcc = queryOne<{ email: string | null }>(
            'SELECT email FROM customer_accounts WHERE customer_id = ? LIMIT 1',
            customerId
          );
          resolvedOrderEmail = linkedAcc?.email || null;
        }
      } else {
        const cRes = execRun(
          'INSERT INTO customers (name, type, phone, email, area, address) VALUES (?, ?, ?, ?, ?, ?)',
          cleanName,
          cType,
          cleanPhone,
          resolvedOrderEmail,
          areaName,
          String(address || '').trim() || areaName
        );
        customerId = cRes.lastInsertRowid;
      }

      const transportFee = areaMeta?.fee ?? resolveOrderTransportFee(null, areaName);
      const year = new Date().getUTCFullYear();
      const orderNumber = nextNumber('orders', 'order_number', `SO-${year}-`, 3);
      // Note: orders start in 'pending' status; payment-instructions confirmation email is NOT sent until admin approves.
      const oRes = execRun(
        `INSERT INTO orders (order_number, customer_id, order_date, status, source, customer_email, transport_fee)
         VALUES (?, ?, date('now'), 'pending', 'web', ?, ?)`,
        orderNumber,
        customerId,
        resolvedOrderEmail,
        transportFee
      );
      const orderId = oRes.lastInsertRowid;

      execRun(
        'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, 1, ?, ?)',
        orderId,
        qty,
        unitPrice
      );

      const eggsSubtotal = qty * unitPrice;
      const orderTotal = eggsSubtotal + transportFee;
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
        `${qty} x Eggs (tray of 30) + Transport (${areaName}: KES ${transportFee}) [${payment_method}${notes ? ' | ' + String(notes).slice(0, 80) : ''}]`
      );

      const { referral_code } = req.body || {};
      const cleanRefCode = String(referral_code || '').trim().toUpperCase();
      let appliedReferralInfo: { referrerName: string; pointsAwarded: number } | null = null;

      // Upgrade any pending 'joined' referral for this signed-in customer on their order (+50 extra = 150 total)
      if (signedCustomer) {
        const joinedRef = queryOne<{
          id: number;
          referrer_account_id: number;
          points_awarded: number;
        }>(
          "SELECT id, referrer_account_id, points_awarded FROM customer_referrals WHERE referred_account_id = ? AND status = 'joined' LIMIT 1",
          signedCustomer.accountId
        );
        if (joinedRef) {
          const delta = Math.max(0, 150 - Number(joinedRef.points_awarded || 0));
          execRun(
            "UPDATE customer_referrals SET status = 'ordered', points_awarded = 150, converted_at = ? WHERE id = ?",
            nowStr(),
            joinedRef.id
          );
          if (delta > 0) {
            execRun(
              'UPDATE customer_accounts SET referral_bonus_points = COALESCE(referral_bonus_points, 0) + ? WHERE id = ?',
              delta,
              joinedRef.referrer_account_id
            );
          }
        }
      } else if (cleanRefCode) {
        const referrer = queryOne<{
          id: number;
          referral_code: string;
          phone: string;
          name: string;
        }>(
          `SELECT ca.id, ca.referral_code, ca.phone, c.name
           FROM customer_accounts ca
           JOIN customers c ON c.id = ca.customer_id
           WHERE UPPER(ca.referral_code) = ? LIMIT 1`,
          cleanRefCode
        );
        const refDigits = String(referrer?.phone || '').replace(/[^0-9]/g, '');
        const refTail = refDigits.length >= 9 ? refDigits.slice(-9) : refDigits;
        if (referrer && (!tail || !refTail || tail !== refTail)) {
          const existingRef = queryOne<{ id: number; status: string; points_awarded: number }>(
            'SELECT id, status, points_awarded FROM customer_referrals WHERE referrer_account_id = ? AND friend_contact = ? LIMIT 1',
            referrer.id,
            cleanPhone
          );
          if (!existingRef) {
            execRun(
              `INSERT INTO customer_referrals
                 (referrer_account_id, referrer_code, friend_name, friend_contact, friend_area, status, points_awarded, invited_at, converted_at)
               VALUES (?, ?, ?, ?, ?, 'ordered', 150, ?, ?)`,
              referrer.id,
              referrer.referral_code,
              cleanName,
              cleanPhone,
              areaName,
              nowStr(),
              nowStr()
            );
            execRun(
              'UPDATE customer_accounts SET referral_bonus_points = COALESCE(referral_bonus_points, 0) + 150 WHERE id = ?',
              referrer.id
            );
            appliedReferralInfo = { referrerName: referrer.name, pointsAwarded: 150 };
          } else if (existingRef.status !== 'ordered') {
            const delta = Math.max(0, 150 - Number(existingRef.points_awarded || 0));
            execRun(
              "UPDATE customer_referrals SET status = 'ordered', points_awarded = 150, converted_at = ? WHERE id = ?",
              nowStr(),
              existingRef.id
            );
            if (delta > 0) {
              execRun(
                'UPDATE customer_accounts SET referral_bonus_points = COALESCE(referral_bonus_points, 0) + ? WHERE id = ?',
                delta,
                referrer.id
              );
            }
            appliedReferralInfo = { referrerName: referrer.name, pointsAwarded: 150 };
          }
        }
      }

      const meta = getClientMeta(req);
      audit(
        'PUBLIC_ORDER_PLACED',
        orderId,
        orderNumber,
        'orders',
        { customer: cleanName, area: areaName, trays: qty, total: orderTotal, payment_method, referralCode: cleanRefCode || null },
        { id: null, name: cleanName, role: 'customer', ip: meta.ip, ua: meta.ua }
      );

      db.exec('COMMIT');

      const detail = orderDetail(orderId);
      res.status(201).json({
        order: detail,
        deliveryFeeEstimate: areaMeta?.fee ?? 100,
        tracking_number: trackingNumber,
        invoice_number: invoiceNumber,
        referralCredited: appliedReferralInfo,
      });
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/tickets', authRateLimiter, (req, res) => {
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

function formatTestimonialRow(row: TestimonialRecord) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    organization: row.organization,
    zone: row.zone,
    segment: row.segment,
    weeklyVolume: row.weekly_volume,
    rating: Number(row.rating || 5),
    outcomeMetric: row.outcome_metric,
    quote: row.quote,
    verifiedSince: row.verified_since,
    photoUrl: sanitizeTestimonialPhotoUrl(row.photo_url),
    createdBy: row.created_by,
    createdAt: row.created_at,
  };
}

function formatSeasonalOfferRow(row: SeasonalOfferRecord) {
  return {
    id: row.id,
    title: row.title,
    subtitle: row.subtitle,
    promoCode: row.promo_code,
    discountNote: row.discount_note,
    mombasaScope: row.mombasa_scope,
    validUntil: row.valid_until,
    isActive: Number(row.is_active || 0) === 1,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
  };
}

app.get('/api/public/seasonal-offers', (_req, res) => {
  try {
    const rows = queryAll<SeasonalOfferRecord>(
      `SELECT id, title, subtitle, promo_code, discount_note, mombasa_scope, valid_until, is_active, updated_by, updated_at
       FROM seasonal_offers
       WHERE is_active = 1
       ORDER BY id DESC`
    );
    res.json({ offers: rows.map(formatSeasonalOfferRow) });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/public/testimonials', (_req, res) => {
  try {
    const rows = queryAll<TestimonialRecord>(
      `SELECT id, name, role, organization, zone, segment, weekly_volume, rating,
              outcome_metric, quote, verified_since, photo_url, created_by, created_at
       FROM testimonials
       ORDER BY id DESC`
    );
    res.json({ testimonials: rows.map(formatTestimonialRow) });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/public/smart-status-optin', authRateLimiter, (req, res) => {
  try {
    const { order_number, phone, opt_in, stages } = req.body || {};
    const cleanPhone = String(phone || '').trim();
    const cleanOrder = order_number ? String(order_number).trim().toUpperCase().slice(0, 40) : null;
    const isOptIn = Boolean(opt_in);
    const validStages = Array.isArray(stages)
      ? stages
          .map((s) => String(s))
          .filter((s) => ['Processing', 'Dispatched', 'Delivered'].includes(s))
      : ['Dispatched', 'Delivered'];
    const stageList = validStages.length > 0 ? validStages : ['Dispatched', 'Delivered'];

    if (!cleanPhone || cleanPhone.replace(/[^0-9]/g, '').length < 9) {
      res.status(400).json({ error: 'Valid Mombasa / Kenya WhatsApp phone number is required' });
      return;
    }

    const existing = cleanOrder
      ? queryOne<{ id: number }>(
          'SELECT id FROM smart_order_subscriptions WHERE phone = ? AND order_number = ?',
          cleanPhone,
          cleanOrder
        )
      : queryOne<{ id: number }>(
          'SELECT id FROM smart_order_subscriptions WHERE phone = ? AND order_number IS NULL',
          cleanPhone
        );

    const stamp = nowStr();
    if (existing) {
      execRun(
        'UPDATE smart_order_subscriptions SET opt_in = ?, stages_json = ?, updated_at = ? WHERE id = ?',
        isOptIn ? 1 : 0,
        JSON.stringify(stageList),
        stamp,
        existing.id
      );
    } else {
      execRun(
        'INSERT INTO smart_order_subscriptions (order_number, phone, opt_in, stages_json, updated_at) VALUES (?, ?, ?, ?, ?)',
        cleanOrder,
        cleanPhone,
        isOptIn ? 1 : 0,
        JSON.stringify(stageList),
        stamp
      );
    }

    res.json({
      saved: true,
      optIn: isOptIn,
      phone: cleanPhone,
      orderNumber: cleanOrder,
      stages: stageList,
      updatedAt: stamp,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// CUSTOMER AUTHENTICATION, ORDER HISTORY & REORDER
// ============================================================================
function issueCustomerSession(req: Request, res: Response, accountId: number): { token: string } {
  const token = crypto.randomBytes(24).toString('base64url');
  const tokenHash = sha256Hex(token);
  execRun(
    'INSERT INTO customer_sessions (token_hash, customer_account_id, expires_at) VALUES (?, ?, ?)',
    tokenHash,
    accountId,
    nowStr(CUSTOMER_SESSION_MINUTES)
  );
  res.cookie(
    CUSTOMER_SESSION_COOKIE,
    token,
    getSessionCookieOptions(req, CUSTOMER_SESSION_MINUTES * 60 * 1000)
  );
  return { token };
}

function formatCustomerPayload(ctx: CustomerAccountContext) {
  return {
    accountId: ctx.accountId,
    customerId: ctx.customerId,
    name: ctx.name,
    email: ctx.email,
    phone: ctx.phone,
    type: ctx.type,
    area: ctx.area,
    address: ctx.address,
    whatsappOptIn: Boolean(ctx.whatsappOptIn),
    whatsappStages:
      ctx.whatsappStages && ctx.whatsappStages.length > 0
        ? ctx.whatsappStages
        : ['Dispatched', 'Delivered'],
    referralCode: ctx.referralCode || '',
    referralBonusPoints: Number(ctx.referralBonusPoints || 0),
    referredByCode: ctx.referredByCode ?? null,
  };
}

app.post('/api/customer/register', authRateLimiter, (req, res) => {
  try {
    const {
      full_name,
      email,
      phone,
      password,
      area = 'Nyali',
      address = '',
      customer_type = 'retail',
      referral_code = '',
    } = req.body || {};

    const cleanName = String(full_name || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPhone = String(phone || '').trim();
    const cleanRefCode = String(referral_code || '').trim().toUpperCase();
    const pw = String(password || '');
    const cType = customer_type === 'institution' ? 'institution' : 'retail';
    const areaMeta = MOMBASA_DELIVERY_AREAS.find((a) => a.area.toLowerCase() === String(area).toLowerCase());
    const areaName = areaMeta ? areaMeta.area : 'Nyali';

    if (!cleanName || !EMAIL_RE.test(cleanEmail) || !cleanPhone) {
      res.status(400).json({ error: 'Full name, valid email, and phone number are required' });
      return;
    }
    if (pw.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters' });
      return;
    }

    const existingEmail = queryOne<{ id: number }>(
      'SELECT id FROM customer_accounts WHERE LOWER(email) = ?',
      cleanEmail
    );
    if (existingEmail) {
      res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
      return;
    }

    const digits = cleanPhone.replace(/[^0-9]/g, '');
    const tail = digits.length >= 9 ? digits.slice(-9) : digits;
    const existingCust = tail
      ? queryOne<{ id: number }>(
          "SELECT c.id FROM customers c WHERE REPLACE(REPLACE(COALESCE(c.phone,''), '+', ''), ' ', '') LIKE ? AND NOT EXISTS (SELECT 1 FROM customer_accounts ca WHERE ca.customer_id = c.id) LIMIT 1",
          `%${tail}%`
        )
      : null;

    const db = getDb();
    db.exec('BEGIN');
    let accountId = 0;
    let customerId = 0;
    let ownReferralCode = '';
    let referredByAccountId: number | null = null;
    let appliedReferrerCode: string | null = null;
    let welcomeBonus = 0;

    try {
      if (cleanRefCode) {
        const referrer = queryOne<{
          id: number;
          email: string;
          phone: string;
          referral_code: string;
        }>(
          'SELECT id, email, phone, referral_code FROM customer_accounts WHERE UPPER(referral_code) = ? LIMIT 1',
          cleanRefCode
        );
        const refDigits = String(referrer?.phone || '').replace(/[^0-9]/g, '');
        const refTail = refDigits.length >= 9 ? refDigits.slice(-9) : refDigits;
        if (
          referrer &&
          referrer.email.toLowerCase() !== cleanEmail &&
          (!tail || !refTail || tail !== refTail)
        ) {
          referredByAccountId = referrer.id;
          appliedReferrerCode = referrer.referral_code;
          welcomeBonus = 50;
        }
      }

      if (existingCust) {
        customerId = existingCust.id;
        execRun(
          'UPDATE customers SET name = COALESCE(NULLIF(?, \'\'), name), email = COALESCE(NULLIF(?, \'\'), email), area = ?, address = COALESCE(NULLIF(?, \'\'), address), type = ? WHERE id = ?',
          cleanName,
          cleanEmail,
          areaName,
          String(address || '').trim(),
          cType,
          customerId
        );
      } else {
        const cRes = execRun(
          'INSERT INTO customers (name, type, phone, email, area, address) VALUES (?, ?, ?, ?, ?, ?)',
          cleanName,
          cType,
          cleanPhone,
          cleanEmail,
          areaName,
          String(address || '').trim() || areaName
        );
        customerId = cRes.lastInsertRowid;
      }

      ownReferralCode = generateUniqueCustomerReferralCode(db, cleanName, customerId);
      const accRes = execRun(
        `INSERT INTO customer_accounts
           (customer_id, email, phone, password_hash, referral_code, referred_by_account_id, referred_by_code, referral_bonus_points, last_login_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        customerId,
        cleanEmail,
        cleanPhone,
        hashPassword(pw),
        ownReferralCode,
        referredByAccountId,
        appliedReferrerCode,
        welcomeBonus,
        nowStr()
      );
      accountId = accRes.lastInsertRowid;

      if (referredByAccountId && appliedReferrerCode) {
        execRun(
          'UPDATE customer_accounts SET referral_bonus_points = COALESCE(referral_bonus_points, 0) + 100 WHERE id = ?',
          referredByAccountId
        );
        const existingInvite = queryOne<{ id: number }>(
          `SELECT id FROM customer_referrals
           WHERE referrer_account_id = ?
             AND (LOWER(friend_contact) = ? OR REPLACE(REPLACE(friend_contact, '+', ''), ' ', '') LIKE ?)
           LIMIT 1`,
          referredByAccountId,
          cleanEmail,
          tail ? `%${tail}%` : cleanPhone
        );
        if (existingInvite) {
          execRun(
            `UPDATE customer_referrals
             SET referred_account_id = ?, friend_name = ?, friend_area = ?, status = 'joined', points_awarded = 100, converted_at = ?
             WHERE id = ?`,
            accountId,
            cleanName,
            areaName,
            nowStr(),
            existingInvite.id
          );
        } else {
          execRun(
            `INSERT INTO customer_referrals
               (referrer_account_id, referrer_code, referred_account_id, friend_name, friend_contact, friend_area, status, points_awarded, invited_at, converted_at)
             VALUES (?, ?, ?, ?, ?, ?, 'joined', 100, ?, ?)`,
            referredByAccountId,
            appliedReferrerCode,
            accountId,
            cleanName,
            cleanPhone || cleanEmail,
            areaName,
            nowStr(),
            nowStr()
          );
        }
      }

      const meta = getClientMeta(req);
      audit(
        'CUSTOMER_REGISTER',
        accountId,
        cleanName,
        'customers',
        { email: cleanEmail, area: areaName, customerId, referralCode: ownReferralCode, referredByCode: appliedReferrerCode },
        { id: null, name: cleanName, role: 'customer', ip: meta.ip, ua: meta.ua }
      );
      db.exec('COMMIT');
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }

    const { token } = issueCustomerSession(req, res, accountId);
    const createdCtx: CustomerAccountContext = {
      accountId,
      customerId,
      name: cleanName,
      email: cleanEmail,
      phone: cleanPhone,
      type: cType,
      area: areaName,
      address: String(address || '').trim() || areaName,
      referralCode: ownReferralCode,
      referralBonusPoints: welcomeBonus,
      referredByCode: appliedReferrerCode,
    };
    res.status(201).json({
      token,
      customer: formatCustomerPayload(createdCtx),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/customer/login', authRateLimiter, (req, res) => {
  try {
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const pw = String(password || '');

    if (!cleanEmail || !pw) {
      res.status(400).json({ error: 'Email and password are required' });
      return;
    }

    const row = queryOne<{
      account_id: number;
      customer_id: number;
      email: string;
      phone: string;
      password_hash: string;
      name: string;
      type: string;
      area: string | null;
      address: string | null;
      whatsapp_opt_in: number;
      whatsapp_stages: string | null;
      referral_code: string | null;
      referral_bonus_points: number;
      referred_by_code: string | null;
    }>(
      `SELECT ca.id AS account_id, ca.customer_id, ca.email,
              COALESCE(NULLIF(c.phone, ''), ca.phone) AS phone,
              ca.password_hash, c.name, c.type, c.area, c.address,
              COALESCE(ca.whatsapp_opt_in, 0) AS whatsapp_opt_in,
              ca.whatsapp_stages,
              ca.referral_code,
              COALESCE(ca.referral_bonus_points, 0) AS referral_bonus_points,
              ca.referred_by_code
       FROM customer_accounts ca
       JOIN customers c ON c.id = ca.customer_id
       WHERE LOWER(ca.email) = ?`,
      cleanEmail
    );

    if (!row || !verifyPassword(pw, row.password_hash)) {
      if (!row) verifyPassword(pw, DUMMY_HASH);
      res.status(401).json({ error: 'Invalid customer email or password' });
      return;
    }

    let ownRefCode = row.referral_code || '';
    if (!ownRefCode) {
      ownRefCode = generateUniqueCustomerReferralCode(getDb(), row.name, row.account_id);
      execRun('UPDATE customer_accounts SET referral_code = ?, last_login_at = ? WHERE id = ?', ownRefCode, nowStr(), row.account_id);
    } else {
      execRun('UPDATE customer_accounts SET last_login_at = ? WHERE id = ?', nowStr(), row.account_id);
    }
    const { token } = issueCustomerSession(req, res, row.account_id);
    const meta = getClientMeta(req);
    audit(
      'CUSTOMER_LOGIN',
      row.account_id,
      row.name,
      'customers',
      { email: row.email, customerId: row.customer_id },
      { id: null, name: row.name, role: 'customer', ip: meta.ip, ua: meta.ua }
    );

    let parsedStages = ['Dispatched', 'Delivered'];
    try {
      if (row.whatsapp_stages) {
        const parsed = JSON.parse(row.whatsapp_stages);
        if (Array.isArray(parsed) && parsed.length > 0) parsedStages = parsed.map(String);
      }
    } catch {
      // keep default
    }

    res.json({
      token,
      customer: formatCustomerPayload({
        accountId: row.account_id,
        customerId: row.customer_id,
        name: row.name,
        email: row.email,
        phone: row.phone,
        type: row.type === 'institution' ? 'institution' : 'retail',
        area: row.area || 'Nyali',
        address: row.address || '',
        whatsappOptIn: Boolean(row.whatsapp_opt_in),
        whatsappStages: parsedStages,
        referralCode: ownRefCode,
        referralBonusPoints: Number(row.referral_bonus_points || 0),
        referredByCode: row.referred_by_code ?? null,
      }),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/customer/logout', (req, res) => {
  const customer = resolveCustomer(req);
  if (customer?.tokenHash) {
    execRun('DELETE FROM customer_sessions WHERE token_hash = ?', customer.tokenHash);
  }
  res.clearCookie(CUSTOMER_SESSION_COOKIE, getSessionCookieOptions(req));
  res.status(204).end();
});

app.get('/api/customer/me', (req, res) => {
  const customer = resolveCustomer(req);
  if (!customer) {
    res.json({ authenticated: false, customer: null });
    return;
  }
  res.json({ authenticated: true, customer: formatCustomerPayload(customer) });
});

app.get('/api/customer/orders', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
  try {
    const cust = req.customer!;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const orders = customerOrdersList(cust.customerId, cust.phone, statusFilter);
    res.json({
      orders,
      customer: formatCustomerPayload(cust),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/customer/orders/:id/reorder', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
  try {
    const cust = req.customer!;
    const sourceOrderId = Number(req.params.id);
    if (!Number.isInteger(sourceOrderId) || sourceOrderId <= 0) {
      res.status(400).json({ error: 'Invalid order ID for reorder' });
      return;
    }

    const digits = String(cust.phone || '').replace(/[^0-9]/g, '');
    const tail = digits.length >= 9 ? digits.slice(-9) : '';
    const sourceOrder = tail
      ? queryOne<{ id: number; order_number: string; area: string | null; address: string | null; customer_type: string }>(
          `SELECT o.id, o.order_number, c.area, c.address, c.type AS customer_type
           FROM orders o
           JOIN customers c ON c.id = o.customer_id
           WHERE o.id = ?
             AND (o.customer_id = ? OR REPLACE(REPLACE(COALESCE(c.phone,''), '+', ''), ' ', '') LIKE ?)`,
          sourceOrderId,
          cust.customerId,
          `%${tail}%`
        )
      : queryOne<{ id: number; order_number: string; area: string | null; address: string | null; customer_type: string }>(
          `SELECT o.id, o.order_number, c.area, c.address, c.type AS customer_type
           FROM orders o
           JOIN customers c ON c.id = o.customer_id
           WHERE o.id = ? AND o.customer_id = ?`,
          sourceOrderId,
          cust.customerId
        );

    if (!sourceOrder) {
      res.status(404).json({ error: 'Past order not found for your account' });
      return;
    }

    const sourceItems = queryAll<{ product_id: number; quantity: number; product_name: string }>(
      `SELECT oi.product_id, oi.quantity, p.name AS product_name
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = ?`,
      sourceOrder.id
    );
    if (!sourceItems.length) {
      res.status(400).json({ error: 'Source order has no items to reorder' });
      return;
    }

    const body = req.body || {};
    const requestedArea = String(body.area || sourceOrder.area || cust.area || 'Nyali').trim();
    const areaMeta = MOMBASA_DELIVERY_AREAS.find(
      (a) => a.area.toLowerCase() === requestedArea.toLowerCase()
    );
    const areaName = areaMeta ? areaMeta.area : requestedArea || 'Nyali';
    const destinationAddress = String(body.address || sourceOrder.address || cust.address || areaName).trim();
    const paymentMethod = body.payment_method === 'cod' ? 'cod' : 'mpesa';
    const cType = cust.type || (sourceOrder.customer_type === 'institution' ? 'institution' : 'retail');

    const db = getDb();
    db.exec('BEGIN');
    let newOrderId = 0;
    let newOrderNumber = '';
    let trackingNumber = '';
    let invoiceNumber = '';
    let orderTotal = 0;
    let totalTrays = 0;

    try {
      const transportFee = areaMeta?.fee ?? resolveOrderTransportFee(null, areaName);
      const year = new Date().getUTCFullYear();
      newOrderNumber = nextNumber('orders', 'order_number', `SO-${year}-`, 3);
      const oRes = execRun(
        `INSERT INTO orders (order_number, customer_id, order_date, status, source, customer_email, transport_fee)
         VALUES (?, ?, date('now'), 'pending', 'web_reorder', ?, ?)`,
        newOrderNumber,
        cust.customerId,
        cust.email || null,
        transportFee
      );
      newOrderId = oRes.lastInsertRowid;

      const summaryParts: string[] = [];
      for (const item of sourceItems) {
        const unitPrice = currentPrice(item.product_id, cType) ?? (cType === 'institution' ? 650 : 500);
        const qty = Math.max(1, Number(item.quantity));
        execRun(
          'INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
          newOrderId,
          item.product_id,
          qty,
          unitPrice
        );
        orderTotal += qty * unitPrice;
        totalTrays += qty;
        summaryParts.push(`${qty} x ${item.product_name}`);
      }
      orderTotal += transportFee;

      trackingNumber = nextNumber('shipments', 'tracking_number', 'LV-TRK-', 4);
      execRun(
        `INSERT INTO shipments (tracking_number, order_id, destination, carrier, status, eta)
         VALUES (?, ?, ?, 'Lymbo Fleet', 'Pending Dispatch', ?)`,
        trackingNumber,
        newOrderId,
        `${areaName}${destinationAddress ? ' - ' + destinationAddress : ''}`,
        areaMeta?.etaHours || 'Same day'
      );

      invoiceNumber = nextNumber('invoices', 'invoice_number', `INV-${year}-`, 4);
      execRun(
        `INSERT INTO invoices (invoice_number, customer_id, order_id, total, status, issue_date, due_date, items_summary)
         VALUES (?, ?, ?, ?, 'Pending', date('now'), date('now', '+14 days'), ?)`,
        invoiceNumber,
        cust.customerId,
        newOrderId,
        orderTotal,
        `${summaryParts.join(', ')} + Transport (${areaName}: KES ${transportFee}) [${paymentMethod} | Reorder of ${sourceOrder.order_number}]`
      );

      const meta = getClientMeta(req);
      audit(
        'CUSTOMER_REORDER',
        newOrderId,
        newOrderNumber,
        'orders',
        {
          reorderedFrom: sourceOrder.order_number,
          customer: cust.name,
          area: areaName,
          trays: totalTrays,
          transportFee,
          total: orderTotal,
        },
        { id: null, name: cust.name, role: 'customer', ip: meta.ip, ua: meta.ua }
      );

      db.exec('COMMIT');
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }

    const detail = orderDetail(newOrderId);
    res.status(201).json({
      order: detail,
      deliveryFeeEstimate: areaMeta?.fee ?? 100,
      tracking_number: trackingNumber,
      invoice_number: invoiceNumber,
      reordered_from: sourceOrder.order_number,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/customer/notifications', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
  try {
    const cust = req.customer!;
    const { opt_in, stages, phone } = req.body || {};
    const isOptIn = Boolean(opt_in);
    const validStages = Array.isArray(stages)
      ? stages
          .map((s) => String(s))
          .filter((s) => ['Processing', 'Dispatched', 'Delivered'].includes(s))
      : cust.whatsappStages || ['Dispatched', 'Delivered'];
    const stageList = validStages.length > 0 ? validStages : ['Dispatched', 'Delivered'];
    const updatedPhone = String(phone || cust.phone || '').trim();

    execRun(
      'UPDATE customer_accounts SET whatsapp_opt_in = ?, whatsapp_stages = ? WHERE id = ?',
      isOptIn ? 1 : 0,
      JSON.stringify(stageList),
      cust.accountId
    );

    if (updatedPhone && updatedPhone !== cust.phone) {
      execRun('UPDATE customer_accounts SET phone = ? WHERE id = ?', updatedPhone, cust.accountId);
      execRun('UPDATE customers SET phone = ? WHERE id = ?', updatedPhone, cust.customerId);
    }

    res.json({
      saved: true,
      customer: formatCustomerPayload({
        ...cust,
        phone: updatedPhone || cust.phone,
        whatsappOptIn: isOptIn,
        whatsappStages: stageList,
      }),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/customer/referrals', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
  try {
    const cust = req.customer!;
    const accRow = queryOne<{
      referral_code: string | null;
      referral_bonus_points: number;
      referred_by_code: string | null;
    }>(
      'SELECT referral_code, COALESCE(referral_bonus_points, 0) AS referral_bonus_points, referred_by_code FROM customer_accounts WHERE id = ?',
      cust.accountId
    );
    let referralCode = accRow?.referral_code || cust.referralCode || '';
    if (!referralCode) {
      referralCode = generateUniqueCustomerReferralCode(getDb(), cust.name, cust.accountId);
      execRun('UPDATE customer_accounts SET referral_code = ? WHERE id = ?', referralCode, cust.accountId);
    }

    const rows = queryAll<{
      id: number;
      friend_name: string;
      friend_contact: string;
      friend_area: string;
      status: 'invited' | 'joined' | 'ordered';
      points_awarded: number;
      invited_at: string;
      converted_at: string | null;
    }>(
      `SELECT id, friend_name, friend_contact, friend_area, status, points_awarded, invited_at, converted_at
       FROM customer_referrals
       WHERE referrer_account_id = ?
       ORDER BY id DESC LIMIT 50`,
      cust.accountId
    );

    res.json({
      referralCode,
      referralBonusPoints: Number(accRow?.referral_bonus_points ?? cust.referralBonusPoints ?? 0),
      referredByCode: accRow?.referred_by_code ?? null,
      referrals: rows.map((r) => ({
        id: r.id,
        friendName: r.friend_name,
        friendContact: r.friend_contact,
        friendArea: r.friend_area,
        status: r.status,
        pointsAwarded: Number(r.points_awarded || 0),
        invitedAt: r.invited_at,
        convertedAt: r.converted_at,
      })),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/customer/referrals/invite', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
  try {
    const cust = req.customer!;
    const { friend_name, friend_contact, friend_area = 'Nyali' } = req.body || {};
    const friendName = String(friend_name || '').trim().slice(0, 80);
    const rawContact = String(friend_contact || '').trim().slice(0, 120);
    const areaMeta = MOMBASA_DELIVERY_AREAS.find(
      (a) => a.area.toLowerCase() === String(friend_area || '').trim().toLowerCase()
    );
    const friendArea = areaMeta ? areaMeta.area : String(friend_area || 'Mombasa').trim().slice(0, 60) || 'Mombasa';

    if (!friendName) {
      res.status(400).json({ error: 'Enter your Mombasa friend or business name' });
      return;
    }

    const isEmail = EMAIL_RE.test(rawContact);
    const phoneDigits = rawContact.replace(/[^0-9]/g, '');
    const isPhone = phoneDigits.length >= 9 && phoneDigits.length <= 15 && !rawContact.includes('@');
    if (!isEmail && !isPhone) {
      res.status(400).json({ error: 'Enter a valid Mombasa phone number (+254...) or email address' });
      return;
    }

    const selfDigits = String(cust.phone || '').replace(/[^0-9]/g, '');
    const selfTail = selfDigits.length >= 9 ? selfDigits.slice(-9) : selfDigits;
    const contactTail = phoneDigits.length >= 9 ? phoneDigits.slice(-9) : phoneDigits;
    if (
      (isEmail && rawContact.toLowerCase() === cust.email.toLowerCase()) ||
      (isPhone && selfTail && contactTail && selfTail === contactTail)
    ) {
      res.status(400).json({ error: 'You cannot refer your own account email or phone number' });
      return;
    }

    let referralCode = cust.referralCode || '';
    if (!referralCode) {
      referralCode = generateUniqueCustomerReferralCode(getDb(), cust.name, cust.accountId);
      execRun('UPDATE customer_accounts SET referral_code = ? WHERE id = ?', referralCode, cust.accountId);
    }

    const normalizedContact = isEmail ? rawContact.toLowerCase() : rawContact;
    const stamp = nowStr();

    execRun(
      `INSERT INTO customer_referrals
         (referrer_account_id, referrer_code, friend_name, friend_contact, friend_area, status, points_awarded, invited_at)
       VALUES (?, ?, ?, ?, ?, 'invited', 0, ?)
       ON CONFLICT(referrer_account_id, friend_contact) DO UPDATE SET
         friend_name = excluded.friend_name,
         friend_area = excluded.friend_area`,
      cust.accountId,
      referralCode,
      friendName,
      normalizedContact,
      friendArea,
      stamp
    );

    const inviteRow = queryOne<{
      id: number;
      friend_name: string;
      friend_contact: string;
      friend_area: string;
      status: string;
      points_awarded: number;
      invited_at: string;
      converted_at: string | null;
    }>(
      'SELECT id, friend_name, friend_contact, friend_area, status, points_awarded, invited_at, converted_at FROM customer_referrals WHERE referrer_account_id = ? AND friend_contact = ?',
      cust.accountId,
      normalizedContact
    );

    res.status(201).json({
      referralCode,
      invite: inviteRow
        ? {
            id: inviteRow.id,
            friendName: inviteRow.friend_name,
            friendContact: inviteRow.friend_contact,
            friendArea: inviteRow.friend_area,
            status: inviteRow.status,
            pointsAwarded: Number(inviteRow.points_awarded || 0),
            invitedAt: inviteRow.invited_at,
            convertedAt: inviteRow.converted_at,
          }
        : null,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// ADMIN TESTIMONIAL & PHOTO MANAGEMENT
// ============================================================================
app.get('/api/admin/testimonials', requireAuth, requirePerm('support:read'), (_req, res) => {
  try {
    const rows = queryAll<TestimonialRecord>(
      `SELECT id, name, role, organization, zone, segment, weekly_volume, rating,
              outcome_metric, quote, verified_since, photo_url, created_by, created_at
       FROM testimonials
       ORDER BY id DESC`
    );
    res.json({ testimonials: rows.map(formatTestimonialRow) });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/admin/testimonials', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
  try {
    const body = req.body || {};
    const name = String(body.name || '').trim();
    const role = String(body.role || '').trim();
    const organization = String(body.organization || '').trim();
    const zone = String(body.zone || 'Nyali').trim();
    const segment = ['hospitality', 'schools', 'retail'].includes(body.segment)
      ? body.segment
      : 'hospitality';
    const weeklyVolume = String(body.weeklyVolume || body.weekly_volume || '20 trays / week').trim();
    const ratingNum = Math.min(5, Math.max(1, parseInt(String(body.rating || 5), 10) || 5));
    const outcomeMetric = String(
      body.outcomeMetric || body.outcome_metric || 'On-time Mombasa dispatch'
    ).trim();
    const quote = String(body.quote || '').trim();
    const verifiedSince = String(body.verifiedSince || body.verified_since || `Client since ${new Date().getUTCFullYear()}`).trim();
    const rawPhoto = body.photoUrl ?? body.photo_url ?? null;

    if (!name || !role || !organization || !quote) {
      res.status(400).json({ error: 'Client name, role, organization, and testimonial quote are required' });
      return;
    }

    let safePhotoUrl: string | null = null;
    if (rawPhoto !== null && String(rawPhoto).trim() !== '') {
      safePhotoUrl = sanitizeTestimonialPhotoUrl(String(rawPhoto));
      if (!safePhotoUrl) {
        res.status(400).json({
          error: 'Photo must be a valid https:// URL or PNG/JPEG/WEBP image upload (max 1.8 MB)',
        });
        return;
      }
    }

    const result = execRun(
      `INSERT INTO testimonials
        (name, role, organization, zone, segment, weekly_volume, rating, outcome_metric, quote, verified_since, photo_url, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      name,
      role,
      organization,
      zone,
      segment,
      weeklyVolume,
      ratingNum,
      outcomeMetric,
      quote,
      verifiedSince,
      safePhotoUrl,
      req.actor?.name || req.actor?.email || 'Admin'
    );

    const created = queryOne<TestimonialRecord>('SELECT * FROM testimonials WHERE id = ?', result.lastInsertRowid);
    audit(
      'TESTIMONIAL_CREATED',
      result.lastInsertRowid,
      name,
      'testimonials',
      { organization, zone, hasPhoto: Boolean(safePhotoUrl) },
      req.actor
    );

    res.status(201).json({
      testimonial: created ? formatTestimonialRow(created) : null,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.delete('/api/admin/testimonials/:id/photo', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid testimonial ID' });
      return;
    }
    const existing = queryOne<TestimonialRecord>('SELECT * FROM testimonials WHERE id = ?', id);
    if (!existing) {
      res.status(404).json({ error: 'Testimonial not found' });
      return;
    }

    execRun('UPDATE testimonials SET photo_url = NULL WHERE id = ?', id);
    audit('TESTIMONIAL_PHOTO_REMOVED', id, existing.name, 'testimonials', { organization: existing.organization }, req.actor);
    const updated = queryOne<TestimonialRecord>('SELECT * FROM testimonials WHERE id = ?', id);
    res.json({ testimonial: updated ? formatTestimonialRow(updated) : null });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.delete('/api/admin/testimonials/:id', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid testimonial ID' });
      return;
    }
    const existing = queryOne<TestimonialRecord>('SELECT * FROM testimonials WHERE id = ?', id);
    if (!existing) {
      res.status(404).json({ error: 'Testimonial not found' });
      return;
    }

    execRun('DELETE FROM testimonials WHERE id = ?', id);
    audit('TESTIMONIAL_DELETED', id, existing.name, 'testimonials', { organization: existing.organization }, req.actor);
    res.json({ deleted: true, id });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

// ============================================================================
// ADMIN SEASONAL OFFERS & MONTHLY PROMOTIONS MANAGEMENT
// ============================================================================
app.get('/api/admin/seasonal-offers', requireAuth, requirePerm('support:read'), (_req, res) => {
  try {
    const rows = queryAll<SeasonalOfferRecord>(
      `SELECT id, title, subtitle, promo_code, discount_note, mombasa_scope, valid_until, is_active, updated_by, updated_at
       FROM seasonal_offers
       ORDER BY is_active DESC, id DESC`
    );
    res.json({ offers: rows.map(formatSeasonalOfferRow) });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/admin/seasonal-offers', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
  try {
    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 120);
    const subtitle = String(body.subtitle || '').trim().slice(0, 260);
    const promoCode = body.promoCode ? String(body.promoCode).trim().toUpperCase().slice(0, 32) : null;
    const discountNote = String(body.discountNote || '').trim().slice(0, 80);
    const mombasaScope = String(body.mombasaScope || 'All Mombasa County Zones').trim().slice(0, 120);
    const validUntil = body.validUntil ? String(body.validUntil).trim().slice(0, 48) : null;
    const isActive = body.isActive === false ? 0 : 1;

    if (!title || !subtitle || !discountNote) {
      res.status(400).json({ error: 'Promotion title, discount summary, and offer details are required' });
      return;
    }

    const result = execRun(
      `INSERT INTO seasonal_offers (title, subtitle, promo_code, discount_note, mombasa_scope, valid_until, is_active, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      title,
      subtitle,
      promoCode,
      discountNote,
      mombasaScope,
      validUntil,
      isActive,
      req.actor?.name || req.actor?.email || 'Admin',
      nowStr()
    );

    const created = queryOne<SeasonalOfferRecord>('SELECT * FROM seasonal_offers WHERE id = ?', result.lastInsertRowid);
    audit('SEASONAL_OFFER_CREATED', result.lastInsertRowid, title, 'seasonal_offers', { promoCode, isActive: isActive === 1 }, req.actor);
    res.status(201).json({ offer: created ? formatSeasonalOfferRow(created) : null });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/admin/seasonal-offers/:id', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid seasonal offer ID' });
      return;
    }
    const existing = queryOne<SeasonalOfferRecord>('SELECT * FROM seasonal_offers WHERE id = ?', id);
    if (!existing) {
      res.status(404).json({ error: 'Seasonal offer not found' });
      return;
    }

    const body = req.body || {};
    const title = body.title !== undefined ? String(body.title).trim().slice(0, 120) : existing.title;
    const subtitle = body.subtitle !== undefined ? String(body.subtitle).trim().slice(0, 260) : existing.subtitle;
    const promoCode = body.promoCode !== undefined
      ? (body.promoCode ? String(body.promoCode).trim().toUpperCase().slice(0, 32) : null)
      : existing.promo_code;
    const discountNote = body.discountNote !== undefined ? String(body.discountNote).trim().slice(0, 80) : existing.discount_note;
    const mombasaScope = body.mombasaScope !== undefined ? String(body.mombasaScope).trim().slice(0, 120) : existing.mombasa_scope;
    const validUntil = body.validUntil !== undefined
      ? (body.validUntil ? String(body.validUntil).trim().slice(0, 48) : null)
      : existing.valid_until;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : existing.is_active;

    if (!title || !subtitle || !discountNote) {
      res.status(400).json({ error: 'Promotion title, discount summary, and offer details cannot be empty' });
      return;
    }

    execRun(
      `UPDATE seasonal_offers
       SET title = ?, subtitle = ?, promo_code = ?, discount_note = ?, mombasa_scope = ?, valid_until = ?, is_active = ?, updated_by = ?, updated_at = ?
       WHERE id = ?`,
      title,
      subtitle,
      promoCode,
      discountNote,
      mombasaScope,
      validUntil,
      isActive,
      req.actor?.name || req.actor?.email || 'Admin',
      nowStr(),
      id
    );

    const updated = queryOne<SeasonalOfferRecord>('SELECT * FROM seasonal_offers WHERE id = ?', id);
    audit('SEASONAL_OFFER_UPDATED', id, title, 'seasonal_offers', { isActive: isActive === 1 }, req.actor);
    res.json({ offer: updated ? formatSeasonalOfferRow(updated) : null });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.delete('/api/admin/seasonal-offers/:id', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid seasonal offer ID' });
      return;
    }
    const existing = queryOne<SeasonalOfferRecord>('SELECT * FROM seasonal_offers WHERE id = ?', id);
    if (!existing) {
      res.status(404).json({ error: 'Seasonal offer not found' });
      return;
    }

    execRun('DELETE FROM seasonal_offers WHERE id = ?', id);
    audit('SEASONAL_OFFER_DELETED', id, existing.title, 'seasonal_offers', { promoCode: existing.promo_code }, req.actor);
    res.json({ deleted: true, id });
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

    const verifySubject = 'Verify your Lymbo Ventures staff account';
    const verifyBody = `Hello ${cleanName}, your 6-digit verification code is ${code}. It expires in 24 hours.`;
    sendOutboxEmail(cleanEmail, verifySubject, 'verification_code', verifyBody);
    const transportStatus = getEmailTransportStatus();
    if (transportStatus.configured) {
      void dispatchEmailMessage({
        toEmail: cleanEmail,
        fromEmail: resolveConfiguredFromEmail(),
        subject: verifySubject,
        textBody: verifyBody,
      });
    }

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
    if (!transportStatus.configured) {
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

    setSessionCookie(req, res, token);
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
    clearSessionCookie(req, res);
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
// LOCKED SUPER-ADMIN SYSTEM CONFIGURATION (/admin/config & /api/admin/config)
// ============================================================================
function buildAdminConfigPayload() {
  return {
    lockedSuperAdminEmail: HARDCODED_SUPER_ADMIN.email,
    lockedRole: HARDCODED_SUPER_ADMIN.role,
    fullAuditTrailAccess: HARDCODED_SUPER_ADMIN.fullAuditTrailAccess,
    elevatedPrivileges: [...HARDCODED_SUPER_ADMIN.elevatedPrivileges],
    locksVerified: verifySuperAdminLockState(),
    deliveryAreas: MOMBASA_DELIVERY_AREAS,
  };
}

app.use('/admin/config', adminConfigGuard);
app.use('/api/admin/config', adminConfigGuard);

app.get('/api/admin/config', (req: AuthedRequest, res) => {
  try {
    audit('ADMIN_CONFIG_ACCESSED', req.actor?.id ?? null, '/api/admin/config', 'admin_config', { method: 'GET' }, req.actor);
    res.json(buildAdminConfigPayload());
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/admin/config', (req: AuthedRequest, res) => {
  res.status(403).json({
    error: `Hardened Super-Admin policy is immutable: privileges, audit logs, and system rights remain exclusively locked to ${SUPER_ADMIN_EMAIL}.`,
    actor: req.actor?.email || SUPER_ADMIN_EMAIL,
  });
});

app.get(['/admin/config', '/admin/config/*'], (req: AuthedRequest, res, next) => {
  try {
    audit('ADMIN_CONFIG_ACCESSED', req.actor?.id ?? null, req.originalUrl, 'admin_config', { method: 'GET' }, req.actor);
    if (req.query.format !== 'json' && req.accepts(['html', 'json']) === 'html') {
      next();
      return;
    }
    res.json(buildAdminConfigPayload());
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
    const rows = queryAll<Record<string, any>>('SELECT * FROM email_outbox ORDER BY id DESC LIMIT 200');
    res.json(
      rows.map((r) => {
        let metadata: Record<string, unknown> | null = null;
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

// Read-only Email Audit Log for confirmation emails (Sent, Duplicate-Blocked, Failed)
app.get('/api/email-audit-log', requirePerm('orders:read'), (req, res) => {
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

// Email Audit Log powered by email_logs store (ordered newest-first by sent_at)
app.get('/api/email-logs', requirePerm('orders:read'), (req, res) => {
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
      where.push('(o.order_number LIKE ? OR CAST(el.order_id AS TEXT) LIKE ? OR el.recipient_email LIKE ? OR COALESCE(el.error_message, \'\') LIKE ?)');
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

function updateLocalDotEnvFile(updates: Record<string, string>): void {
  const envPath = path.resolve(__dirname, '.env');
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

app.get('/api/email-settings', requirePerm('orders:read'), (_req, res) => {
  try {
    res.json({
      settings: getEmailSettingsPublic(),
      transport: getEmailTransportStatus(),
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/email-settings', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
  try {
    const rawAppPass = typeof req.body?.appPassword === 'string'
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

    const actorName = req.actor?.name || req.actor?.email || 'Admin';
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

    updateLocalDotEnvFile({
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
      req.actor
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

app.post('/api/email-settings/verify', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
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
      req.actor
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

// ============================================================================
// ADMIN LIVE STOREFRONT & ORDER PRICING MANAGEMENT
// ============================================================================
app.get('/api/admin/price-drop-alerts', requirePerm('orders:read'), (_req, res) => {
  try {
    const subscribers = queryAll<{
      id: number;
      phone: string;
      normalized_phone: string;
      sku_id: string;
      min_drop_kes: number;
      is_active: number;
      last_notified_price: number | null;
      created_at: string;
      updated_at: string;
    }>('SELECT * FROM price_drop_alerts WHERE is_active = 1 ORDER BY id DESC LIMIT 100');

    const dispatches = queryAll<{
      id: number;
      sku_id: string;
      sku_label: string;
      old_price: number;
      new_price: number;
      drop_kes: number;
      drop_pct: number;
      subscriber_count: number;
      triggered_by: string | null;
      created_at: string;
    }>('SELECT * FROM price_drop_dispatches ORDER BY id DESC LIMIT 25');

    res.json({
      activeSubscribers: subscribers.length,
      subscribers: subscribers.map((s) => ({
        id: s.id,
        phone: s.phone,
        normalizedPhone: s.normalized_phone,
        skuId: s.sku_id,
        skuLabel: PRICE_DROP_SKU_LABELS[s.sku_id] || s.sku_id,
        minDropKes: Number(s.min_drop_kes || 20),
        lastNotifiedPrice: s.last_notified_price != null ? Number(s.last_notified_price) : null,
        updatedAt: s.updated_at,
      })),
      dispatches,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/admin/pricing', requirePerm('orders:read'), (_req, res) => {
  try {
    const live = getLiveCatalogPricingPayload();
    const history = queryAll(
      'SELECT id, product_id, customer_type, price, effective_from FROM prices ORDER BY id DESC LIMIT 20'
    );
    const activeSubscribers =
      queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM price_drop_alerts WHERE is_active = 1')?.cnt ?? 0;
    res.json({
      ...live,
      history,
      priceDropSubscribers: activeSubscribers,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.put('/api/admin/pricing', requirePerm('orders:edit'), (req: AuthedRequest, res) => {
  try {
    const {
      retailPrice,
      institutionPrice,
      skuPrices,
    } = req.body || {};

    const current = getLiveCatalogPricingPayload();
    const incomingSkus: Record<string, number> = {};

    if (skuPrices && typeof skuPrices === 'object') {
      for (const [skuId, val] of Object.entries(skuPrices as Record<string, unknown>)) {
        if (!Object.prototype.hasOwnProperty.call(current.skuPrices, skuId)) continue;
        const num = Number(val);
        if (!Number.isFinite(num) || num <= 0 || num > 500_000) {
          res.status(400).json({ error: `Price for ${skuId} must be between KES 1 and KES 500,000` });
          return;
        }
        incomingSkus[skuId] = Math.round(num * 100) / 100;
      }
    }

    const nextRetailRaw =
      retailPrice != null
        ? Number(retailPrice)
        : incomingSkus['grade-a-retail-tray'] != null
        ? incomingSkus['grade-a-retail-tray']
        : current.retailPrice;

    const nextInstRaw =
      institutionPrice != null
        ? Number(institutionPrice)
        : incomingSkus['jumbo-lpo-tray'] != null
        ? incomingSkus['jumbo-lpo-tray']
        : current.institutionPrice;

    if (!Number.isFinite(nextRetailRaw) || nextRetailRaw <= 0 || nextRetailRaw > 500_000) {
      res.status(400).json({ error: 'Retail tray price must be between KES 1 and KES 500,000' });
      return;
    }
    if (!Number.isFinite(nextInstRaw) || nextInstRaw <= 0 || nextInstRaw > 500_000) {
      res.status(400).json({ error: 'Institutional tray price must be between KES 1 and KES 500,000' });
      return;
    }

    const nextRetail = Math.round(nextRetailRaw * 100) / 100;
    const nextInst = Math.round(nextInstRaw * 100) / 100;
    const actorName = req.actor?.name || 'Admin';
    const stamp = nowStr();
    const today = todayStr();

    const finalSkus: Record<string, number> = {
      ...current.skuPrices,
      ...incomingSkus,
      'grade-a-retail-tray': nextRetail,
      'jumbo-lpo-tray': nextInst,
    };

    // If admin updated retail price without explicitly overriding the 12-tray crate and crate matched old 12x formula, keep synced
    if (
      nextRetail !== current.retailPrice &&
      incomingSkus['bulk-12-tray-crate'] == null &&
      current.skuPrices['bulk-12-tray-crate'] === current.retailPrice * 12
    ) {
      finalSkus['bulk-12-tray-crate'] = nextRetail * 12;
    }

    const trackedDropSkus = [
      'grade-a-retail-tray',
      'jumbo-lpo-tray',
      'kienyeji-free-range',
      'bulk-12-tray-crate',
    ] as const;

    const triggeredPriceDrops: Array<{
      skuId: string;
      skuLabel: string;
      skuName: string;
      oldPrice: number;
      newPrice: number;
      previousPriceKes: number;
      newPriceKes: number;
      dropKes: number;
      dropPct: number;
      subscriberCount: number;
      sampleWhatsappUrl: string | null;
      sampleWhatsAppUrls: Array<{ phone: string; whatsappUrl: string }>;
    }> = [];

    const db = getDb();
    db.exec('BEGIN');
    try {
      if (nextRetail !== current.retailPrice) {
        execRun(
          'INSERT INTO prices (product_id, customer_type, price, effective_from) VALUES (1, ?, ?, ?)',
          'retail',
          nextRetail,
          today
        );
      }
      if (nextInst !== current.institutionPrice) {
        execRun(
          'INSERT INTO prices (product_id, customer_type, price, effective_from) VALUES (1, ?, ?, ?)',
          'institution',
          nextInst,
          today
        );
      }

      for (const [skuId, priceVal] of Object.entries(finalSkus)) {
        execRun(
          'UPDATE catalog_sku_prices SET price_kes = ?, updated_by = ?, updated_at = ? WHERE sku_id = ?',
          priceVal,
          actorName,
          stamp,
          skuId
        );
      }

      // Check significant price drops on egg tray SKUs (>= KES 20 drop OR >= 5% reduction)
      for (const skuId of trackedDropSkus) {
        const oldPrice = Number(current.skuPrices[skuId] || 0);
        const newPrice = Number(finalSkus[skuId] || 0);
        const dropKes = Math.round((oldPrice - newPrice) * 100) / 100;
        const dropPct = oldPrice > 0 ? Math.round((dropKes / oldPrice) * 1000) / 10 : 0;
        if (dropKes >= 20 || dropPct >= 5) {
          const matchingSubs = queryAll<{ id: number; normalized_phone: string; phone: string }>(
            `SELECT id, normalized_phone, phone
             FROM price_drop_alerts
             WHERE is_active = 1
               AND (sku_id = ? OR sku_id = 'all-eggs')
               AND min_drop_kes <= ?`,
            skuId,
            dropKes
          );
          const skuLabel = PRICE_DROP_SKU_LABELS[skuId] || skuId;
          execRun(
            `INSERT INTO price_drop_dispatches
               (sku_id, sku_label, old_price, new_price, drop_kes, drop_pct, subscriber_count, triggered_by, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            skuId,
            skuLabel,
            oldPrice,
            newPrice,
            dropKes,
            dropPct,
            matchingSubs.length,
            actorName,
            stamp
          );
          for (const sub of matchingSubs) {
            execRun(
              'UPDATE price_drop_alerts SET last_notified_price = ?, updated_at = ? WHERE id = ?',
              newPrice,
              stamp,
              sub.id
            );
          }
          const firstSub = matchingSubs[0];
          const sampleMsg = `Lymbo Ventures Mombasa Price Drop Alert: ${skuLabel} dropped by KES ${dropKes.toLocaleString()} (${dropPct}% OFF) — now KES ${newPrice.toLocaleString()} (was KES ${oldPrice.toLocaleString()}). Order now via 0727 811 266!`;
          const sampleWhatsAppUrls = matchingSubs
            .filter((sub) => Boolean(sub?.normalized_phone))
            .slice(0, 3)
            .map((sub) => ({
              phone: sub.phone || `+${sub.normalized_phone}`,
              whatsappUrl: `https://wa.me/${sub.normalized_phone}?text=${encodeURIComponent(sampleMsg)}`,
            }));
          triggeredPriceDrops.push({
            skuId,
            skuLabel,
            skuName: skuLabel,
            oldPrice,
            newPrice,
            previousPriceKes: oldPrice,
            newPriceKes: newPrice,
            dropKes,
            dropPct,
            subscriberCount: matchingSubs.length,
            sampleWhatsappUrl: firstSub?.normalized_phone
              ? `https://wa.me/${firstSub.normalized_phone}?text=${encodeURIComponent(sampleMsg)}`
              : null,
            sampleWhatsAppUrls,
          });
        }
      }

      audit(
        'PRICING_UPDATED',
        1,
        `Retail KES ${nextRetail} · LPO KES ${nextInst}`,
        'prices',
        { retailPrice: nextRetail, institutionPrice: nextInst, skuPrices: finalSkus, priceDrops: triggeredPriceDrops.length },
        req.actor
      );

      db.exec('COMMIT');
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }

    // Broadcast live flash-sale / price-drop notifications for significant drops
    for (const drop of triggeredPriceDrops) {
      createAndBroadcastPushNotification({
        eventType: 'flash_sale',
        productId: drop.skuId,
        productName: drop.skuLabel,
        title: `Price Drop: ${drop.skuLabel} now KES ${drop.newPrice.toLocaleString()}`,
        body: `Dropped by KES ${drop.dropKes.toLocaleString()} (${drop.dropPct}% OFF from KES ${drop.oldPrice.toLocaleString()}). ${drop.subscriberCount} WhatsApp alert subscriber(s) notified.`,
        discountNote: `${drop.dropPct}% PRICE DROP`,
        triggeredBy: actorName,
      });
    }

    const updated = getLiveCatalogPricingPayload();
    const history = queryAll(
      'SELECT id, product_id, customer_type, price, effective_from FROM prices ORDER BY id DESC LIMIT 20'
    );
    const activeSubscribers =
      queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM price_drop_alerts WHERE is_active = 1')?.cnt ?? 0;

    broadcastPricingUpdateEvent({
      retailPrice: updated.retailPrice,
      institutionPrice: updated.institutionPrice,
      skuPrices: updated.skuPrices,
      priceDrops: triggeredPriceDrops,
    });

    res.json({
      ...updated,
      history,
      priceDropSubscribers: activeSubscribers,
      priceDropAlertsTriggered: triggeredPriceDrops,
    });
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
  customers: { table: 'customers', cols: ['name', 'type', 'phone', 'email', 'area', 'address'], required: ['name'], family: 'orders', auditAction: 'RECORD_MODIFIED', allowDelete: true },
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

// Enriched Shipments list showing dispatch clearance (M-Pesa transaction code check)
app.get('/api/shipments', requirePerm('dispatch:read'), (_req, res) => {
  try {
    const rows = queryAll<Record<string, any>>(
      `SELECT s.*,
              o.order_number,
              o.status AS order_status,
              o.approved_at,
              o.transport_fee,
              o.mpesa_transaction_code,
              o.mpesa_code_shared_via,
              o.mpesa_code_submitted_at,
              o.payment_verified_at,
              o.payment_verified_by,
              c.name AS customer_name,
              c.phone AS customer_phone,
              c.area AS customer_area,
              COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = o.id), 0) AS eggs_subtotal,
              COALESCE((SELECT SUM(amount) FROM payments WHERE order_id = o.id), 0) AS paid_amount,
              (SELECT mpesa_code FROM payments WHERE order_id = o.id AND mpesa_code IS NOT NULL AND TRIM(mpesa_code) != '' ORDER BY id DESC LIMIT 1) AS payment_mpesa_code
       FROM shipments s
       LEFT JOIN orders o ON o.id = s.order_id
       LEFT JOIN customers c ON c.id = o.customer_id
       ORDER BY s.id DESC`
    );

    const enriched = rows.map((r) => {
      if (!r.order_id) {
        return {
          ...r,
          eggs_subtotal: 0,
          transport_fee: 0,
          total_bill: 0,
          paid_amount: 0,
          dispatch_cleared: false,
          dispatch_block_reason: 'Shipment is not linked to an approved & paid order.',
        };
      }
      const clearance = checkOrderDispatchClearance(Number(r.order_id));
      return {
        ...r,
        eggs_subtotal: clearance.eggsSubtotal,
        transport_fee: clearance.transportFee,
        total_bill: clearance.totalBill,
        paid_amount: clearance.paidAmount,
        balance: clearance.balance,
        mpesa_transaction_code: clearance.mpesaTransactionCode,
        mpesa_code_shared_via: clearance.mpesaCodeSharedVia,
        mpesa_code_submitted_at: clearance.mpesaCodeSubmittedAt,
        payment_verified_at: clearance.paymentVerifiedAt,
        payment_verified_by: clearance.paymentVerifiedBy,
        dispatch_cleared: clearance.allowed,
        dispatch_block_reason: clearance.reason,
      };
    });

    res.json(enriched);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

for (const [resName, spec] of Object.entries(RESOURCES)) {
  if (resName !== 'shipments') {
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
  }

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
        const requestedStatus = String(data.status || 'Pending Dispatch');
        if (requestedStatus !== 'Pending Dispatch' && requestedStatus !== 'Cancelled') {
          const linkedOrderId = Number(data.order_id || 0);
          if (!linkedOrderId) {
            res.status(400).json({
              error: 'Cannot dispatch a shipment without an approved order and client M-Pesa transaction code.',
              dispatchBlocked: true,
            });
            return;
          }
          const clearance = checkOrderDispatchClearance(linkedOrderId);
          if (!clearance.allowed) {
            audit(
              'DISPATCH_BLOCKED_UNPAID',
              linkedOrderId,
              clearance.orderNumber || null,
              'shipments',
              { attemptedStatus: requestedStatus, reason: clearance.reason },
              req.actor
            );
            res.status(400).json({
              error: clearance.reason || 'Dispatch blocked until client shares M-Pesa transaction code.',
              dispatchBlocked: true,
              clearance,
            });
            return;
          }
        }
        data.tracking_number = data.tracking_number || nextNumber('shipments', 'tracking_number', 'LV-TRK-', 4);
      } else if (resName === 'invoices') {
        const order = queryOne<any>('SELECT * FROM orders WHERE id = ?', Number(data.order_id));
        if (!order) {
          res.status(400).json({ error: 'A valid order_id is required' });
          return;
        }
        const custArea = queryOne<{ area: string | null }>('SELECT area FROM customers WHERE id = ?', order.customer_id);
        const items = queryAll<any>(
          'SELECT oi.quantity, oi.unit_price, p.name FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?',
          order.id
        );
        const eggsSubtotal = items.reduce((a, i) => a + i.quantity * i.unit_price, 0);
        const transportFee = resolveOrderTransportFee(order.transport_fee, custArea?.area);
        const total = data.total != null ? Number(data.total) : eggsSubtotal + transportFee;
        if (!Number.isFinite(total) || total <= 0) {
          res.status(400).json({ error: 'Invoice total must be above zero' });
          return;
        }
        const summary =
          data.items_summary ||
          `${items.map((i) => `${i.quantity} x ${i.name}`).join(', ')}${
            transportFee > 0 ? ` + Transport (${custArea?.area || 'Mombasa'}: KES ${transportFee})` : ''
          }`;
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
      const existingRow = queryOne<Record<string, any>>(`SELECT * FROM ${spec.table} WHERE id = ?`, rid);
      if (!existingRow) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      if (resName === 'tickets' && req.body?.status === 'Resolved' && !hasPerm(req.actor!, 'support:resolve')) {
        res.status(403).json({ error: 'Forbidden: requires support:resolve permission to resolve tickets' });
        return;
      }
      if (resName === 'shipments' && req.body?.status !== undefined) {
        const nextShipStatus = String(req.body.status);
        const dispatchStatuses = ['In Transit', 'Out for Delivery', 'Delivered'];
        if (dispatchStatuses.includes(nextShipStatus)) {
          const linkedOrderId = Number(req.body.order_id ?? existingRow.order_id ?? 0);
          if (!linkedOrderId) {
            res.status(400).json({
              error: 'Cannot dispatch a shipment without a linked order and M-Pesa transaction code.',
              dispatchBlocked: true,
            });
            return;
          }
          const clearance = checkOrderDispatchClearance(linkedOrderId);
          if (!clearance.allowed) {
            audit(
              'DISPATCH_BLOCKED_UNPAID',
              linkedOrderId,
              clearance.orderNumber || null,
              'shipments',
              { shipmentId: rid, attemptedStatus: nextShipStatus, reason: clearance.reason },
              req.actor
            );
            res.status(400).json({
              error: clearance.reason || 'Dispatch blocked until client shares M-Pesa transaction code.',
              dispatchBlocked: true,
              clearance,
            });
            return;
          }
        }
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
    const {
      customer_id,
      lpo_id,
      items,
      order_date,
      status = 'pending',
      source = 'portal',
      assigned_to,
      customer_email,
      transport_fee,
    } = req.body || {};
    const cust = queryOne<any>('SELECT * FROM customers WHERE id = ?', Number(customer_id));
    if (!cust) {
      res.status(400).json({ error: 'A valid customer_id is required' });
      return;
    }
    const resolvedTransportFee =
      transport_fee !== undefined && transport_fee !== null && Number.isFinite(Number(transport_fee))
        ? Math.max(0, Number(transport_fee))
        : resolveOrderTransportFee(null, cust.area);
    const accountEmailRow = queryOne<{ email: string | null }>(
      'SELECT email FROM customer_accounts WHERE customer_id = ? LIMIT 1',
      cust.id
    );
    const resolvedOrderEmail =
      [customer_email, cust.email, accountEmailRow?.email]
        .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : ''))
        .find((v) => isValidDeliveryEmail(v)) || null;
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
        `INSERT INTO orders (order_number, customer_id, lpo_id, assigned_to, order_date, status, source, customer_email, transport_fee)
         VALUES (?, ?, ?, ?, COALESCE(?, date('now')), ?, ?, ?, ?)`,
        orderNo,
        cust.id,
        lpo ? lpo.id : null,
        rep,
        order_date ?? null,
        status,
        source,
        resolvedOrderEmail,
        resolvedTransportFee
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
      const trackingNumber = nextNumber('shipments', 'tracking_number', 'LV-TRK-', 4);
      const areaMeta = MOMBASA_DELIVERY_AREAS.find(
        (a) => a.area.toLowerCase() === String(cust.area || '').toLowerCase()
      );
      execRun(
        `INSERT INTO shipments (tracking_number, order_id, destination, carrier, status, eta)
         VALUES (?, ?, ?, 'Lymbo Fleet', 'Pending Dispatch', ?)`,
        trackingNumber,
        orderId,
        `${cust.area || 'Mombasa'}${cust.address ? ' - ' + cust.address : ''}`,
        areaMeta?.etaHours || 'Same day'
      );
      db.exec('COMMIT');
    } catch (innerErr) {
      db.exec('ROLLBACK');
      throw innerErr;
    }

    const detail = orderDetail(orderId);
    audit('ORDER_MODIFIED', orderId, detail?.order_number || null, 'orders', { method: 'POST', transportFee: resolvedTransportFee }, req.actor);
    res.status(201).json(detail);
  } catch (err) {
    handleSqliteError(res, err);
  }
});

interface OrderApprovalEmailDraft {
  orderId: number;
  orderNumber: string;
  currentStatus: string;
  customerId: number;
  customerName: string;
  customerPhone: string | null;
  customerArea: string;
  customerAddress: string | null;
  recipientEmail: string;
  hasRealRecipientEmail: boolean;
  fromEmail: string;
  subject: string;
  paybillNumber: string;
  accountNumber: string;
  eggsSubtotal: number;
  transportFee: number;
  totalBilled: number;
  amountPaid: number;
  amountToPay: number;
  formattedEggsSubtotal: string;
  formattedTransportFee: string;
  formattedTotalBilled: string;
  formattedAmountPaid: string;
  formattedAmount: string;
  itemsSummary: string;
  body: string;
  htmlBody: string;
  alreadyApproved: boolean;
  alreadyEmailed: boolean;
  approvalEmailSentAt: string | null;
  approvalEmailId: number | null;
  existingOutboxId: number | null;
  existingOutboxToEmail: string | null;
  existingOutboxSubject: string | null;
  existingOutboxSentAt: string | null;
  existingOutboxBody: string | null;
  existingOutboxPaybill: string | null;
  existingOutboxAccount: string | null;
  existingOutboxAmount: number | null;
}

function formatKesCurrency(amount: number): string {
  return `KES ${Number(amount || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function buildOrderApprovalEmailDraft(orderId: number, approverName: string): OrderApprovalEmailDraft | null {
  const existing = queryOne<{
    id: number;
    order_number: string;
    customer_id: number;
    status: string;
    customer_email: string | null;
    transport_fee: number | null;
    approval_email_sent_at: string | null;
    approval_email_id: number | null;
    customer_name: string;
    customer_phone: string | null;
    customer_area: string | null;
    customer_address: string | null;
    linked_customer_email: string | null;
    account_email: string | null;
  }>(
    `SELECT o.id, o.order_number, o.customer_id, o.status, o.customer_email, o.transport_fee,
            o.approval_email_sent_at, o.approval_email_id,
            c.name AS customer_name, c.phone AS customer_phone, c.area AS customer_area, c.address AS customer_address,
            c.email AS linked_customer_email,
            (SELECT ca.email FROM customer_accounts ca WHERE ca.customer_id = c.id LIMIT 1) AS account_email
     FROM orders o
     JOIN customers c ON c.id = o.customer_id
     WHERE o.id = ?`,
    orderId
  );

  if (!existing) return null;

  const items = queryAll<{ quantity: number; unit_price: number; name: string }>(
    `SELECT oi.quantity, oi.unit_price, p.name
     FROM order_items oi
     JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id = ?`,
    orderId
  );
  const eggsSubtotal = items.reduce((sum, it) => sum + Number(it.quantity) * Number(it.unit_price), 0);
  const customerArea = existing.customer_area || 'Mombasa';
  const transportFee = resolveOrderTransportFee(existing.transport_fee, customerArea);
  const totalBilled = eggsSubtotal + transportFee;
  const paidRow = queryOne<{ paid: number }>(
    'SELECT COALESCE(SUM(amount), 0) AS paid FROM payments WHERE order_id = ?',
    orderId
  );
  const amountPaid = Number(paidRow?.paid || 0);
  const amountToPay = Math.max(0, totalBilled - amountPaid);
  const itemsSummary =
    items.length > 0 ? items.map((i) => `${i.quantity} x ${i.name}`).join(', ') : 'Eggs (tray of 30)';
  const paybillNumber = '625625';
  const accountNumber = '20159160';

  const candidateEmail = [existing.customer_email, existing.linked_customer_email, existing.account_email]
    .map((val) => (typeof val === 'string' ? val.trim().toLowerCase() : ''))
    .find((val) => isValidDeliveryEmail(val));
  const hasRealRecipientEmail = Boolean(candidateEmail);
  const recipientEmail = candidateEmail || '';

  const fromEmail = resolveConfiguredFromEmail();
  const formattedEggsSubtotal = formatKesCurrency(eggsSubtotal);
  const formattedTransportFee = formatKesCurrency(transportFee);
  const formattedTotalBilled = formatKesCurrency(totalBilled);
  const formattedAmountPaid = formatKesCurrency(amountPaid);
  const formattedAmount = formatKesCurrency(amountToPay);
  const subject = `Order ${existing.order_number} Approved — M-Pesa Paybill ${paybillNumber} Payment Instructions`;
  const body = [
    `Hello ${existing.customer_name},`,
    `Your Lymbo Ventures order ${existing.order_number} has been approved by ${approverName || 'Administration'}.`,
    `Order Reference: ${existing.order_number} (ID #${existing.id})`,
    `Client Summary: ${existing.customer_name} · ${customerArea}${existing.customer_address ? ` (${existing.customer_address})` : ''}`,
    `Items Summary: ${itemsSummary}`,
    `Paybill Number: ${paybillNumber} (Lymbo Ventures Ltd)`,
    `Account Number: ${accountNumber}`,
    `Cost of Eggs (Subtotal): ${formattedEggsSubtotal}`,
    `Transport Fee (${customerArea}): ${formattedTransportFee}`,
    `Total Bill (Eggs + Transport): ${formattedTotalBilled}`,
    `Amount Paid: ${formattedAmountPaid}`,
    `Amount to Be Paid: ${formattedAmount}`,
    `IMPORTANT BEFORE DISPATCH: After completing payment via Lipa na M-Pesa Paybill ${paybillNumber} / Account ${accountNumber}, please share your M-Pesa Transaction Code on our Order Tracker or via WhatsApp (+254 727 811 266). Dispatch cannot proceed until your transaction code is received and verified. Queries: 0727 811 266 or ${WEBSITE_SENDER_EMAIL}.`,
  ].join('\n');

  const htmlBody = buildPaybillConfirmationHtml({
    orderId: existing.id,
    orderNumber: existing.order_number,
    customerName: existing.customer_name,
    customerArea,
    customerAddress: existing.customer_address,
    itemsSummary,
    paybillNumber,
    accountNumber,
    formattedEggsSubtotal,
    formattedTransportFee,
    formattedTotalBilled,
    formattedAmountPaid,
    formattedAmount,
    approvedBy: approverName || 'Administration',
  });

  const existingOutbox = queryOne<{
    id: number;
    to_email: string;
    subject: string;
    body: string;
    sent_at: string;
    metadata_json: string | null;
  }>(
    "SELECT id, to_email, subject, body, sent_at, metadata_json FROM email_outbox WHERE order_id = ? AND type = 'order_approval_payment' LIMIT 1",
    orderId
  );

  let existingMeta: Record<string, unknown> | null = null;
  if (existingOutbox?.metadata_json) {
    try {
      existingMeta = JSON.parse(existingOutbox.metadata_json) as Record<string, unknown>;
    } catch {
      existingMeta = null;
    }
  }

  const alreadyApproved = existing.status === 'approved';
  const alreadyEmailed = Boolean(existing.approval_email_sent_at) || Boolean(existingOutbox);

  return {
    orderId: existing.id,
    orderNumber: existing.order_number,
    currentStatus: existing.status,
    customerId: existing.customer_id,
    customerName: existing.customer_name,
    customerPhone: existing.customer_phone,
    customerArea,
    customerAddress: existing.customer_address,
    recipientEmail,
    hasRealRecipientEmail,
    fromEmail,
    subject,
    paybillNumber,
    accountNumber,
    eggsSubtotal,
    transportFee,
    totalBilled,
    amountPaid,
    amountToPay,
    formattedEggsSubtotal,
    formattedTransportFee,
    formattedTotalBilled,
    formattedAmountPaid,
    formattedAmount,
    itemsSummary,
    body,
    htmlBody,
    alreadyApproved,
    alreadyEmailed,
    approvalEmailSentAt: existing.approval_email_sent_at ?? existingOutbox?.sent_at ?? null,
    approvalEmailId: existing.approval_email_id ?? existingOutbox?.id ?? null,
    existingOutboxId: existingOutbox?.id ?? null,
    existingOutboxToEmail: existingOutbox?.to_email ?? null,
    existingOutboxSubject: existingOutbox?.subject ?? null,
    existingOutboxSentAt: existingOutbox?.sent_at ?? null,
    existingOutboxBody: existingOutbox?.body ?? null,
    existingOutboxPaybill: existingMeta?.paybillNumber ? String(existingMeta.paybillNumber) : null,
    existingOutboxAccount: existingMeta?.accountNumber ? String(existingMeta.accountNumber) : null,
    existingOutboxAmount: existingMeta?.amountToPay !== undefined ? Number(existingMeta.amountToPay) : null,
  };
}

async function transitionOrderStatusWithApprovalEmail(params: {
  orderId: number;
  nextStatus: string;
  assignedTo?: number | null;
  source?: string | null;
  actor: ActorContext;
}): Promise<{
  found: boolean;
  previousStatus: string;
  nextStatus: string;
  emailSent: boolean;
  duplicateBlocked: boolean;
  emailError: string | null;
  outboxEmailId: number | null;
  emailPreview: {
    toEmail: string;
    subject: string;
    paybillNumber: string;
    accountNumber: string;
    amountToPay: number;
    orderNumber: string;
    sentAt: string;
  } | null;
}> {
  const db = getDb();
  const actorName = params.actor.name || params.actor.email || 'Admin';
  const stamp = nowStr();
  const isoStamp = new Date().toISOString();

  // Phase 1: Atomically update & commit order status so valid order approvals never roll back if email provider fails
  let draft: OrderApprovalEmailDraft | null = null;
  let previousStatus = '';
  db.exec('BEGIN IMMEDIATE');
  try {
    draft = buildOrderApprovalEmailDraft(params.orderId, actorName);
    if (!draft) {
      db.exec('COMMIT');
      return {
        found: false,
        previousStatus: '',
        nextStatus: params.nextStatus,
        emailSent: false,
        duplicateBlocked: false,
        emailError: null,
        outboxEmailId: null,
        emailPreview: null,
      };
    }

    previousStatus = draft.currentStatus;
    const updates: string[] = ['status = ?'];
    const updateArgs: unknown[] = [params.nextStatus];
    if (params.assignedTo !== undefined) {
      updates.push('assigned_to = ?');
      updateArgs.push(params.assignedTo);
    }
    if (params.source !== undefined) {
      updates.push('source = ?');
      updateArgs.push(params.source);
    }
    if (params.nextStatus === 'approved') {
      updates.push('approved_at = COALESCE(approved_at, ?)');
      updateArgs.push(stamp);
      updates.push('approved_by = COALESCE(approved_by, ?)');
      updateArgs.push(actorName);
    }

    execRun(`UPDATE orders SET ${updates.join(', ')} WHERE id = ?`, ...(updateArgs as any[]), params.orderId);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  let emailSent = false;
  let duplicateBlocked = false;
  let emailError: string | null = null;
  let outboxEmailId: number | null = draft.approvalEmailId ?? null;
  let emailPreview: {
    toEmail: string;
    subject: string;
    paybillNumber: string;
    accountNumber: string;
    amountToPay: number;
    orderNumber: string;
    sentAt: string;
  } | null = null;

  // Phase 2: Dispatch Paybill confirmation email upon approval (or enforce duplicate guard if already sent)
  if (params.nextStatus === 'approved') {
    if (draft.alreadyEmailed) {
      duplicateBlocked = true;
      const resolvedTo = draft.existingOutboxToEmail || draft.recipientEmail || 'unknown';
      const resolvedSubject = draft.existingOutboxSubject || draft.subject;
      const resolvedPaybill = draft.existingOutboxPaybill || draft.paybillNumber;
      const resolvedAccount = draft.existingOutboxAccount || draft.accountNumber;
      const resolvedAmount = draft.existingOutboxAmount ?? draft.amountToPay;
      const originalSentAt = draft.approvalEmailSentAt || draft.existingOutboxSentAt || null;

      if (draft.existingOutboxId) {
        outboxEmailId = draft.existingOutboxId;
      }
      emailPreview = {
        toEmail: resolvedTo,
        subject: resolvedSubject,
        paybillNumber: resolvedPaybill,
        accountNumber: resolvedAccount,
        amountToPay: resolvedAmount,
        orderNumber: draft.orderNumber,
        sentAt: originalSentAt || stamp,
      };

      recordEmailAuditLog({
        orderId: draft.orderId,
        orderNumber: draft.orderNumber,
        outboxEmailId: outboxEmailId ?? null,
        emailType: 'order_approval_payment',
        recipientEmail: resolvedTo,
        subject: resolvedSubject,
        status: 'duplicate_blocked',
        paybillNumber: resolvedPaybill,
        accountNumber: resolvedAccount,
        amountKes: resolvedAmount,
        actorName,
        actorRole: params.actor.role,
        reason: 'Duplicate-email guard blocked resend: confirmation email already sent',
        attemptedAt: stamp,
        sentAt: originalSentAt,
      });
    } else if (!draft.hasRealRecipientEmail) {
      emailError = 'Missing or invalid customer email address on order and customer profile.';
      recordEmailLog({
        orderId: draft.orderId,
        recipientEmail: 'missing-email',
        status: 'Failed',
        errorMessage: emailError,
        sentAt: isoStamp,
        emailType: 'paybill_confirmation',
      });
      recordEmailAuditLog({
        orderId: draft.orderId,
        orderNumber: draft.orderNumber,
        outboxEmailId: null,
        emailType: 'order_approval_payment',
        recipientEmail: 'missing-email',
        subject: draft.subject,
        status: 'failed',
        paybillNumber: draft.paybillNumber,
        accountNumber: draft.accountNumber,
        amountKes: draft.amountToPay,
        actorName,
        actorRole: params.actor.role,
        reason: emailError,
        attemptedAt: stamp,
        failedAt: stamp,
      });
    } else {
      const dispatchOutcome = await dispatchEmailMessage({
        toEmail: draft.recipientEmail,
        fromEmail: draft.fromEmail,
        subject: draft.subject,
        textBody: draft.body,
        htmlBody: draft.htmlBody,
      });

      if (!dispatchOutcome.ok) {
        emailError = dispatchOutcome.errorMessage || 'Email delivery provider returned an error.';
        recordEmailLog({
          orderId: draft.orderId,
          recipientEmail: draft.recipientEmail,
          status: 'Failed',
          errorMessage: emailError,
          sentAt: isoStamp,
          emailType: 'paybill_confirmation',
        });
        recordEmailAuditLog({
          orderId: draft.orderId,
          orderNumber: draft.orderNumber,
          outboxEmailId: null,
          emailType: 'order_approval_payment',
          recipientEmail: draft.recipientEmail,
          subject: draft.subject,
          status: 'failed',
          paybillNumber: draft.paybillNumber,
          accountNumber: draft.accountNumber,
          amountKes: draft.amountToPay,
          actorName,
          actorRole: params.actor.role,
          reason: `Dispatch failed (${dispatchOutcome.provider}): ${emailError}`,
          attemptedAt: stamp,
          failedAt: stamp,
        });
      } else {
        const metadata = {
          orderId: draft.orderId,
          orderNumber: draft.orderNumber,
          customerName: draft.customerName,
          customerPhone: draft.customerPhone,
          area: draft.customerArea,
          itemsSummary: draft.itemsSummary,
          paybillNumber: draft.paybillNumber,
          accountNumber: draft.accountNumber,
          eggsSubtotal: draft.eggsSubtotal,
          transportFee: draft.transportFee,
          totalBilled: draft.totalBilled,
          amountPaid: draft.amountPaid,
          amountToPay: draft.amountToPay,
          currency: 'KES',
          approvedBy: actorName,
          approvedAt: stamp,
          provider: dispatchOutcome.provider,
          providerMessageId: dispatchOutcome.providerMessageId ?? null,
        };

        outboxEmailId = sendOutboxEmail(draft.recipientEmail, draft.subject, 'order_approval_payment', draft.body, {
          orderId: draft.orderId,
          metadata,
        });

        const guardRes = execRun(
          'UPDATE orders SET approval_email_sent_at = ?, approval_email_id = ? WHERE id = ? AND approval_email_sent_at IS NULL',
          stamp,
          outboxEmailId,
          draft.orderId
        );
        if (guardRes.changes === 0) {
          duplicateBlocked = true;
          recordEmailAuditLog({
            orderId: draft.orderId,
            orderNumber: draft.orderNumber,
            outboxEmailId,
            emailType: 'order_approval_payment',
            recipientEmail: draft.recipientEmail,
            subject: draft.subject,
            status: 'duplicate_blocked',
            paybillNumber: draft.paybillNumber,
            accountNumber: draft.accountNumber,
            amountKes: draft.amountToPay,
            actorName,
            actorRole: params.actor.role,
            reason: 'Concurrent duplicate order approval confirmation email guard triggered',
            attemptedAt: stamp,
            sentAt: stamp,
          });
        } else {
          emailSent = true;
          emailPreview = {
            toEmail: draft.recipientEmail,
            subject: draft.subject,
            paybillNumber: draft.paybillNumber,
            accountNumber: draft.accountNumber,
            amountToPay: draft.amountToPay,
            orderNumber: draft.orderNumber,
            sentAt: stamp,
          };

          recordEmailLog({
            orderId: draft.orderId,
            recipientEmail: draft.recipientEmail,
            status: 'Success',
            errorMessage: null,
            sentAt: isoStamp,
            emailType: 'paybill_confirmation',
          });

          recordEmailAuditLog({
            orderId: draft.orderId,
            orderNumber: draft.orderNumber,
            outboxEmailId,
            emailType: 'order_approval_payment',
            recipientEmail: draft.recipientEmail,
            subject: draft.subject,
            status: 'sent',
            paybillNumber: draft.paybillNumber,
            accountNumber: draft.accountNumber,
            amountKes: draft.amountToPay,
            actorName,
            actorRole: params.actor.role,
            reason: `Order approved — Paybill confirmation email dispatched via ${dispatchOutcome.provider}`,
            attemptedAt: stamp,
            sentAt: stamp,
          });
        }
      }
    }
  }

  return {
    found: true,
    previousStatus,
    nextStatus: params.nextStatus,
    emailSent,
    duplicateBlocked,
    emailError,
    outboxEmailId,
    emailPreview,
  };
}

app.get('/api/orders/:id/email-preview', requirePerm('orders:read'), (req: AuthedRequest, res) => {
  try {
    const oid = Number(req.params.id);
    if (!Number.isInteger(oid) || oid <= 0) {
      res.status(400).json({ error: 'Invalid order ID' });
      return;
    }

    const approverName = req.actor?.name || req.actor?.email || 'Administration';
    const draft = buildOrderApprovalEmailDraft(oid, approverName);
    if (!draft) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const resolvedAmount = draft.existingOutboxAmount ?? draft.amountToPay;
    const formattedAmount = formatKesCurrency(resolvedAmount);

    res.json({
      orderId: draft.orderId,
      orderNumber: draft.orderNumber,
      currentStatus: draft.currentStatus,
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      customerArea: draft.customerArea,
      customerAddress: draft.customerAddress,
      alreadyApproved: draft.alreadyApproved,
      alreadyEmailed: draft.alreadyEmailed,
      hasRealRecipientEmail: draft.hasRealRecipientEmail,
      approvalEmailSentAt: draft.approvalEmailSentAt,
      preview: {
        fromEmail: draft.fromEmail,
        toEmail: draft.existingOutboxToEmail || draft.recipientEmail || '',
        subject: draft.existingOutboxSubject || draft.subject,
        paybillNumber: draft.existingOutboxPaybill || draft.paybillNumber,
        accountNumber: draft.existingOutboxAccount || draft.accountNumber,
        eggsSubtotal: draft.eggsSubtotal,
        transportFee: draft.transportFee,
        totalBilled: draft.totalBilled,
        amountPaid: draft.amountPaid,
        amountToPay: resolvedAmount,
        formattedEggsSubtotal: draft.formattedEggsSubtotal,
        formattedTransportFee: draft.formattedTransportFee,
        formattedTotalBilled: draft.formattedTotalBilled,
        formattedAmountPaid: draft.formattedAmountPaid,
        formattedAmount,
        itemsSummary: draft.itemsSummary,
        body: draft.existingOutboxBody || draft.body,
        htmlBody: draft.htmlBody,
      },
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/orders/:id/approve', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
  try {
    const oid = Number(req.params.id);
    if (!Number.isInteger(oid) || oid <= 0) {
      res.status(400).json({ error: 'Invalid order ID' });
      return;
    }

    const result = await transitionOrderStatusWithApprovalEmail({
      orderId: oid,
      nextStatus: 'approved',
      actor: req.actor!,
    });

    if (!result.found) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const detail = orderDetail(oid);
    audit(
      result.emailSent
        ? 'ORDER_APPROVED_EMAIL_SENT'
        : result.duplicateBlocked
        ? 'ORDER_APPROVAL_DUPLICATE_GUARD'
        : 'ORDER_APPROVED_EMAIL_FAILED',
      oid,
      detail?.order_number || null,
      'orders',
      {
        previousStatus: result.previousStatus,
        nextStatus: result.nextStatus,
        emailSent: result.emailSent,
        duplicateBlocked: result.duplicateBlocked,
        emailError: result.emailError,
        outboxEmailId: result.outboxEmailId,
      },
      req.actor
    );

    res.json({
      order: detail,
      emailSent: result.emailSent,
      duplicateBlocked: result.duplicateBlocked,
      emailError: result.emailError,
      outboxEmailId: result.outboxEmailId,
      emailPreview: result.emailPreview,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/orders/:id/resend-email', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
  try {
    const oid = Number(req.params.id);
    if (!Number.isInteger(oid) || oid <= 0) {
      res.status(400).json({ error: 'Invalid order ID' });
      return;
    }

    const existing = queryOne<{ id: number; status: string; approval_email_sent_at: string | null }>(
      'SELECT id, status, approval_email_sent_at FROM orders WHERE id = ?',
      oid
    );
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }
    if (!['approved', 'confirmed', 'processing'].includes(existing.status)) {
      res.status(400).json({ error: 'Order must be approved before sending Paybill payment confirmation email.' });
      return;
    }

    const result = await transitionOrderStatusWithApprovalEmail({
      orderId: oid,
      nextStatus: 'approved',
      actor: req.actor!,
    });

    const detail = orderDetail(oid);
    audit(
      result.emailSent
        ? 'ORDER_APPROVED_EMAIL_SENT'
        : result.duplicateBlocked
        ? 'ORDER_APPROVAL_DUPLICATE_GUARD'
        : 'ORDER_APPROVED_EMAIL_FAILED',
      oid,
      detail?.order_number || null,
      'orders',
      {
        action: 'retry_after_failure',
        emailSent: result.emailSent,
        duplicateBlocked: result.duplicateBlocked,
        emailError: result.emailError,
      },
      req.actor
    );

    res.json({
      order: detail,
      emailSent: result.emailSent,
      duplicateBlocked: result.duplicateBlocked,
      emailError: result.emailError,
      outboxEmailId: result.outboxEmailId,
      emailPreview: result.emailPreview,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post(
  '/api/orders/:id/verify-mpesa',
  requireAnyPerm(['orders:edit', 'accounts:create', 'accounts:approve', 'dispatch:edit']),
  (req: AuthedRequest, res) => {
    try {
      const oid = Number(req.params.id);
      if (!Number.isInteger(oid) || oid <= 0) {
        res.status(400).json({ error: 'Invalid order ID' });
        return;
      }

      const mpesaCode = normalizeMpesaTransactionCode(req.body?.mpesa_code);
      if (!mpesaCode) {
        res.status(400).json({
          error: 'Enter a valid M-Pesa transaction code (8-16 alphanumeric characters, e.g. UJK92817XP)',
        });
        return;
      }

      const sharedViaRaw = String(req.body?.shared_via || 'whatsapp').trim().toLowerCase();
      const sharedVia = ['portal', 'whatsapp', 'staff', 'daraja'].includes(sharedViaRaw)
        ? sharedViaRaw
        : 'whatsapp';

      const existing = queryOne<any>('SELECT * FROM orders WHERE id = ?', oid);
      if (!existing) {
        res.status(404).json({ error: 'Order not found' });
        return;
      }
      if (existing.status === 'cancelled') {
        res.status(400).json({ error: 'Cannot verify payment on a cancelled order' });
        return;
      }
      const isApproved =
        Boolean(existing.approved_at) ||
        ['approved', 'confirmed', 'processing', 'delivered'].includes(String(existing.status).toLowerCase());
      if (!isApproved) {
        res.status(400).json({
          error: 'Order must be approved by an administrator before verifying M-Pesa payment for dispatch.',
        });
        return;
      }

      const stamp = nowStr();
      const actorName = req.actor?.name || req.actor?.email || 'Staff';

      execRun(
        `UPDATE orders
         SET mpesa_transaction_code = ?,
             mpesa_code_shared_via = ?,
             mpesa_code_submitted_at = COALESCE(mpesa_code_submitted_at, ?),
             payment_verified_at = ?,
             payment_verified_by = ?
         WHERE id = ?`,
        mpesaCode,
        sharedVia,
        stamp,
        stamp,
        actorName,
        oid
      );

      // Record payment entry if requested or if amount is supplied and code isn't already recorded
      const markPaid = req.body?.mark_paid !== false;
      if (markPaid) {
        const existingPay = queryOne<{ id: number }>(
          'SELECT id FROM payments WHERE UPPER(mpesa_code) = ? LIMIT 1',
          mpesaCode
        );
        if (!existingPay) {
          const detailBefore = orderDetail(oid);
          const payAmount =
            req.body?.amount !== undefined && Number(req.body.amount) > 0
              ? Number(req.body.amount)
              : Math.max(0, Number(detailBefore?.balance ?? detailBefore?.total ?? 0));
          if (payAmount > 0) {
            execRun(
              'INSERT INTO payments (order_id, amount, method, mpesa_code) VALUES (?, ?, ?, ?)',
              oid,
              payAmount,
              'mpesa',
              mpesaCode
            );
            syncInvoices();
          }
        }
      }

      const detail = orderDetail(oid);
      audit(
        'MPESA_CODE_VERIFIED_FOR_DISPATCH',
        oid,
        detail?.order_number || null,
        'orders',
        { mpesaCode, sharedVia, verifiedBy: actorName },
        req.actor
      );
      res.json({
        ok: true,
        order: detail,
        mpesa_transaction_code: mpesaCode,
        dispatch_cleared: true,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  }
);

app.put('/api/orders/:id', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
  try {
    const oid = Number(req.params.id);
    const existing = queryOne<{ id: number; status: string }>('SELECT id, status FROM orders WHERE id = ?', oid);
    if (!existing) {
      res.status(404).json({ error: 'Order not found' });
      return;
    }

    const allowedStatuses = ['draft', 'pending', 'approved', 'confirmed', 'processing', 'delivered', 'cancelled'];
    const requestedStatus = req.body?.status !== undefined ? String(req.body.status) : existing.status;
    if (!allowedStatuses.includes(requestedStatus)) {
      res.status(400).json({ error: `status must be one of: ${allowedStatuses.join(', ')}` });
      return;
    }

    if (requestedStatus === 'processing' || requestedStatus === 'delivered') {
      const clearance = checkOrderDispatchClearance(oid);
      if (!clearance.allowed) {
        audit(
          'DISPATCH_BLOCKED_UNPAID',
          oid,
          clearance.orderNumber || null,
          'orders',
          { attemptedStatus: requestedStatus, reason: clearance.reason },
          req.actor
        );
        res.status(400).json({
          error: clearance.reason || 'Dispatch blocked until client shares M-Pesa transaction code.',
          dispatchBlocked: true,
          clearance,
        });
        return;
      }
    }

    const hasAssignedTo = req.body && req.body.assigned_to !== undefined;
    const hasSource = req.body && req.body.source !== undefined;
    const hasStatus = req.body && req.body.status !== undefined;
    if (!hasAssignedTo && !hasSource && !hasStatus) {
      res.status(400).json({ error: 'You can update: status, assigned_to, source' });
      return;
    }

    const result = await transitionOrderStatusWithApprovalEmail({
      orderId: oid,
      nextStatus: requestedStatus,
      assignedTo: hasAssignedTo ? req.body.assigned_to : undefined,
      source: hasSource ? req.body.source : undefined,
      actor: req.actor!,
    });

    const detail = orderDetail(oid);
    audit(
      result.emailSent
        ? 'ORDER_APPROVED_EMAIL_SENT'
        : result.duplicateBlocked
        ? 'ORDER_APPROVAL_DUPLICATE_GUARD'
        : result.emailError
        ? 'ORDER_APPROVED_EMAIL_FAILED'
        : 'ORDER_MODIFIED',
      oid,
      detail?.order_number || null,
      'orders',
      {
        status: detail?.status,
        emailSent: result.emailSent,
        duplicateBlocked: result.duplicateBlocked,
        emailError: result.emailError,
      },
      req.actor
    );

    res.json({
      ...detail,
      emailSent: result.emailSent,
      duplicateBlocked: result.duplicateBlocked,
      emailError: result.emailError,
      emailPreview: result.emailPreview,
    });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/orders/batch-status', requirePerm('orders:edit'), async (req: AuthedRequest, res) => {
  try {
    const { orderIds, status } = req.body || {};
    if (!Array.isArray(orderIds) || !orderIds.length) {
      res.status(400).json({ error: 'orderIds must be a non-empty array' });
      return;
    }
    const allowedStatuses = ['draft', 'pending', 'approved', 'confirmed', 'processing', 'delivered', 'cancelled'];
    if (!allowedStatuses.includes(status)) {
      res.status(400).json({ error: `status must be one of: ${allowedStatuses.join(', ')}` });
      return;
    }
    const ids = orderIds.map((x: unknown) => Number(x)).filter((n: number) => Number.isInteger(n) && n > 0);
    if (!ids.length) {
      res.status(400).json({ error: 'No valid numeric order IDs provided' });
      return;
    }

    if (status === 'processing' || status === 'delivered') {
      for (const id of ids) {
        const clearance = checkOrderDispatchClearance(id);
        if (!clearance.allowed) {
          audit(
            'DISPATCH_BLOCKED_UNPAID',
            id,
            clearance.orderNumber || null,
            'orders',
            { attemptedStatus: status, batch: true, reason: clearance.reason },
            req.actor
          );
          res.status(400).json({
            error: clearance.reason || `Order #${id} cannot be dispatched without M-Pesa transaction code.`,
            dispatchBlocked: true,
            clearance,
          });
          return;
        }
      }
    }

    let emailsSent = 0;
    let duplicatesBlocked = 0;
    let emailsFailed = 0;
    for (const id of ids) {
      const outcome = await transitionOrderStatusWithApprovalEmail({
        orderId: id,
        nextStatus: status,
        actor: req.actor!,
      });
      if (outcome.emailSent) emailsSent += 1;
      if (outcome.duplicateBlocked) duplicatesBlocked += 1;
      if (outcome.emailError) emailsFailed += 1;
    }

    audit(
      'ORDER_BATCH_UPDATED',
      ids.join(','),
      `${ids.length} orders`,
      'orders',
      { status, count: ids.length, emailsSent, duplicatesBlocked, emailsFailed },
      req.actor
    );
    res.json({ updatedCount: ids.length, status, emailsSent, duplicatesBlocked, emailsFailed });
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
    const clearance = checkOrderDispatchClearance(order.id);
    if (!clearance.allowed) {
      audit(
        'DISPATCH_BLOCKED_UNPAID',
        order.id,
        clearance.orderNumber || null,
        'deliveries',
        { reason: clearance.reason },
        req.actor
      );
      res.status(400).json({
        error: clearance.reason || 'Dispatch & delivery note blocked until client shares M-Pesa transaction code.',
        dispatchBlocked: true,
        clearance,
      });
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
    const normalizedCode = mpesa_code ? String(mpesa_code).trim().toUpperCase() : null;
    const r = execRun(
      'INSERT INTO payments (order_id, amount, method, mpesa_code) VALUES (?, ?, ?, ?)',
      Number(order_id),
      amt,
      method,
      normalizedCode
    );
    const stamp = nowStr();
    const actorName = req.actor?.name || req.actor?.email || 'Accounts';
    execRun(
      `UPDATE orders
       SET mpesa_transaction_code = COALESCE(?, mpesa_transaction_code),
           mpesa_code_shared_via = COALESCE(mpesa_code_shared_via, 'staff'),
           mpesa_code_submitted_at = COALESCE(mpesa_code_submitted_at, ?),
           payment_verified_at = COALESCE(payment_verified_at, ?),
           payment_verified_by = COALESCE(payment_verified_by, ?)
       WHERE id = ?`,
      normalizedCode,
      stamp,
      stamp,
      actorName,
      Number(order_id)
    );
    syncInvoices();
    const created = queryOne('SELECT * FROM payments WHERE id = ?', r.lastInsertRowid);
    audit('PAYMENT_RECORDED', r.lastInsertRowid, String(normalizedCode || `PAY-${r.lastInsertRowid}`), 'payments', { order_id, amount: amt, method }, req.actor);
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
    const {
      product_id = 1,
      sku_id = 'grade-a-retail-tray',
      quantity,
      unit_cost = null,
      supplier_id = null,
      note = null,
    } = req.body || {};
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
    audit('STOCK_CHANGED', r.lastInsertRowid, kind, 'stock', { quantity: qty, sku_id, note }, req.actor);

    // Automatically push real-time Restock alerts to subscribed browser clients when stock increases
    let pushAlert: ReturnType<typeof createAndBroadcastPushNotification> = null;
    if (kind === 'purchase' || (kind === 'adjustment' && qty > 0)) {
      const targetSku = VALID_PUSH_EGG_GRADES.has(String(sku_id))
        ? String(sku_id)
        : 'grade-a-retail-tray';
      const gradeLabel = EGG_GRADE_CATALOG_LABELS[targetSku] || 'Grade A Farm Egg Tray (30 Eggs)';
      const currentRows = stockOnHand();
      const updatedStock = Math.max(
        0,
        Number(currentRows.find((s) => s.product_id === Number(product_id))?.in_stock ?? 0)
      );
      pushAlert = createAndBroadcastPushNotification({
        eventType: 'restock',
        productId: targetSku,
        productName: gradeLabel,
        title: `Fresh Restock: ${gradeLabel}`,
        body: `+${qty} trays logged into Mombasa cold-room (${updatedStock} trays available for same-day dispatch).`,
        stockTrays: updatedStock,
        triggeredBy: req.actor?.name || 'Dispatch Desk',
      });
    }

    res.status(201).json({ ...created, pushAlert });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/admin/push-alerts/broadcast', requirePerm('dispatch:create'), (req: AuthedRequest, res) => {
  try {
    const {
      eventType = 'flash_sale',
      productId = 'grade-a-retail-tray',
      title,
      body,
      promoCode = null,
      discountNote = null,
    } = req.body || {};

    const cleanType = eventType === 'restock' ? 'restock' : 'flash_sale';
    const cleanSku = VALID_PUSH_EGG_GRADES.has(String(productId))
      ? String(productId)
      : 'grade-a-retail-tray';
    const gradeName = EGG_GRADE_CATALOG_LABELS[cleanSku] || 'All Mombasa Egg Grades';
    const cleanTitle = String(title || '').trim();
    const cleanBody = String(body || '').trim();

    if (!cleanTitle || !cleanBody) {
      res.status(400).json({ error: 'Alert title and message body are required' });
      return;
    }

    const stockRows = stockOnHand();
    const primaryStock = Math.max(0, Number(stockRows.find((s) => s.product_id === 1)?.in_stock ?? 0));

    const notification = createAndBroadcastPushNotification({
      eventType: cleanType,
      productId: cleanSku,
      productName: gradeName,
      title: cleanTitle,
      body: cleanBody,
      promoCode: promoCode ? String(promoCode) : null,
      discountNote: discountNote ? String(discountNote) : null,
      stockTrays: primaryStock,
      triggeredBy: req.actor?.name || 'Admin Operations',
    });

    audit(
      'PUSH_ALERT_BROADCAST',
      notification?.id ?? 0,
      cleanType,
      'push_notifications',
      { productId: cleanSku, title: cleanTitle, promoCode },
      req.actor
    );

    res.status(201).json({ notification });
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

app.get(
  '/api/reports/analytics',
  requireAnyPerm(['orders:read', 'accounts:read', 'dispatch:read']),
  (req, res) => {
    try {
      const timeframeRaw = String(req.query.timeframe || '6m').toLowerCase();
      const timeframe: '6m' | '12m' | 'all' =
        timeframeRaw === '12m' || timeframeRaw === 'all' ? timeframeRaw : '6m';

      const segmentRaw = String(req.query.segment || 'all').toLowerCase();
      const segment: 'all' | 'retail' | 'institution' =
        segmentRaw === 'retail' || segmentRaw === 'institution' ? segmentRaw : 'all';

      const statusScopeRaw = String(req.query.statusScope || 'active').toLowerCase();
      const statusScope: 'active' | 'confirmed' =
        statusScopeRaw === 'confirmed' ? 'confirmed' : 'active';

      const conditions: string[] = ["o.status != 'cancelled'"];
      const params: any[] = [];
      if (statusScope === 'confirmed') {
        conditions.push("o.status IN ('approved', 'confirmed', 'processing', 'delivered')");
      }
      if (segment !== 'all') {
        conditions.push('c.type = ?');
        params.push(segment);
      }

      const whereSql = conditions.join(' AND ');

      interface OrderAnalyticsRow {
        id: number;
        order_date: string;
        status: string;
        transport_fee: number | null;
        area: string | null;
        customer_type: 'retail' | 'institution';
        trays: number;
        eggs_subtotal: number;
        paid_amount: number;
      }

      const rawOrders = queryAll<OrderAnalyticsRow>(
        `SELECT o.id,
                substr(o.order_date, 1, 10) AS order_date,
                o.status,
                o.transport_fee,
                COALESCE(NULLIF(TRIM(c.area), ''), 'Mombasa Island') AS area,
                COALESCE(c.type, 'retail') AS customer_type,
                COALESCE((SELECT SUM(oi.quantity) FROM order_items oi WHERE oi.order_id = o.id), 0) AS trays,
                COALESCE((SELECT SUM(oi.quantity * oi.unit_price) FROM order_items oi WHERE oi.order_id = o.id), 0) AS eggs_subtotal,
                COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.order_id = o.id), 0) AS paid_amount
         FROM orders o
         JOIN customers c ON c.id = o.customer_id
         WHERE ${whereSql}
         ORDER BY o.order_date ASC, o.id ASC`,
        ...params
      );

      // Build month buckets from orders
      const monthBuckets = new Map<
        string,
        {
          monthKey: string;
          ordersCount: number;
          traysSold: number;
          eggsSold: number;
          eggsRevenue: number;
          transportRevenue: number;
          totalRevenue: number;
          paymentsCollected: number;
          retailTrays: number;
          institutionTrays: number;
        }
      >();

      const zoneBuckets = new Map<
        string,
        {
          area: string;
          ordersCount: number;
          traysSold: number;
          eggsRevenue: number;
          transportRevenue: number;
          totalRevenue: number;
          retailOrders: number;
          institutionOrders: number;
        }
      >();

      let totalOrders = 0;
      let totalTrays = 0;
      let totalEggsRevenue = 0;
      let totalTransportRevenue = 0;
      let totalPaymentsCollected = 0;

      for (const row of rawOrders) {
        const areaName = String(row.area || 'Mombasa Island').trim() || 'Mombasa Island';
        const trays = Number(row.trays || 0);
        const eggsSub = Number(row.eggs_subtotal || 0);
        const transport = resolveOrderTransportFee(row.transport_fee, areaName);
        const billTotal = eggsSub + transport;
        const paid = Number(row.paid_amount || 0);
        const isInstitution = row.customer_type === 'institution';

        totalOrders += 1;
        totalTrays += trays;
        totalEggsRevenue += eggsSub;
        totalTransportRevenue += transport;
        totalPaymentsCollected += paid;

        const mKey = /^\d{4}-\d{2}/.test(String(row.order_date || ''))
          ? String(row.order_date).slice(0, 7)
          : new Date().toISOString().slice(0, 7);

        const existingMonth = monthBuckets.get(mKey) || {
          monthKey: mKey,
          ordersCount: 0,
          traysSold: 0,
          eggsSold: 0,
          eggsRevenue: 0,
          transportRevenue: 0,
          totalRevenue: 0,
          paymentsCollected: 0,
          retailTrays: 0,
          institutionTrays: 0,
        };
        existingMonth.ordersCount += 1;
        existingMonth.traysSold += trays;
        existingMonth.eggsSold += trays * 30;
        existingMonth.eggsRevenue += eggsSub;
        existingMonth.transportRevenue += transport;
        existingMonth.totalRevenue += billTotal;
        existingMonth.paymentsCollected += paid;
        if (isInstitution) {
          existingMonth.institutionTrays += trays;
        } else {
          existingMonth.retailTrays += trays;
        }
        monthBuckets.set(mKey, existingMonth);

        const existingZone = zoneBuckets.get(areaName) || {
          area: areaName,
          ordersCount: 0,
          traysSold: 0,
          eggsRevenue: 0,
          transportRevenue: 0,
          totalRevenue: 0,
          retailOrders: 0,
          institutionOrders: 0,
        };
        existingZone.ordersCount += 1;
        existingZone.traysSold += trays;
        existingZone.eggsRevenue += eggsSub;
        existingZone.transportRevenue += transport;
        existingZone.totalRevenue += billTotal;
        if (isInstitution) {
          existingZone.institutionOrders += 1;
        } else {
          existingZone.retailOrders += 1;
        }
        zoneBuckets.set(areaName, existingZone);
      }

      // Build continuous monthly sequence
      const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const formatMonthLabel = (ym: string) => {
        const [yStr, mStr] = ym.split('-');
        const mIdx = Number(mStr) - 1;
        return `${MONTH_NAMES[mIdx] || mStr} ${yStr}`;
      };
      const addMonths = (ym: string, delta: number): string => {
        const [y, m] = ym.split('-').map(Number);
        const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
        return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      };

      const sortedKeys = Array.from(monthBuckets.keys()).sort();
      const nowYm = new Date().toISOString().slice(0, 7);
      const latestOrderYm = sortedKeys.length > 0 ? sortedKeys[sortedKeys.length - 1] : nowYm;
      const endYm = latestOrderYm > nowYm ? latestOrderYm : nowYm;

      let startYm: string;
      if (timeframe === '6m') {
        startYm = addMonths(endYm, -5);
      } else if (timeframe === '12m') {
        startYm = addMonths(endYm, -11);
      } else {
        const earliestOrderYm = sortedKeys[0] || addMonths(endYm, -5);
        const minSixStart = addMonths(endYm, -5);
        startYm = earliestOrderYm < minSixStart ? earliestOrderYm : minSixStart;
      }

      const monthlyTrends: Array<{
        monthKey: string;
        monthLabel: string;
        shortMonth: string;
        ordersCount: number;
        traysSold: number;
        eggsSold: number;
        eggsRevenue: number;
        transportRevenue: number;
        totalRevenue: number;
        paymentsCollected: number;
        retailTrays: number;
        institutionTrays: number;
      }> = [];

      let cursor = startYm;
      let guard = 0;
      while (cursor <= endYm && guard < 60) {
        const bucket = monthBuckets.get(cursor);
        const [, mStr] = cursor.split('-');
        monthlyTrends.push({
          monthKey: cursor,
          monthLabel: formatMonthLabel(cursor),
          shortMonth: MONTH_NAMES[Number(mStr) - 1] || cursor,
          ordersCount: bucket?.ordersCount || 0,
          traysSold: bucket?.traysSold || 0,
          eggsSold: bucket?.eggsSold || 0,
          eggsRevenue: bucket?.eggsRevenue || 0,
          transportRevenue: bucket?.transportRevenue || 0,
          totalRevenue: bucket?.totalRevenue || 0,
          paymentsCollected: bucket?.paymentsCollected || 0,
          retailTrays: bucket?.retailTrays || 0,
          institutionTrays: bucket?.institutionTrays || 0,
        });
        cursor = addMonths(cursor, 1);
        guard += 1;
      }

      // Filter summary metrics to match active timeframe window when 6m/12m is chosen?
      // Wait: calculate summary totals over the filtered orders in the selected window so KPI cards match the chart!
      const windowMonthKeys = new Set(monthlyTrends.map((m) => m.monthKey));
      const windowedOrders = rawOrders.filter((r) => {
        const mKey = /^\d{4}-\d{2}/.test(String(r.order_date || ''))
          ? String(r.order_date).slice(0, 7)
          : nowYm;
        return windowMonthKeys.has(mKey);
      });

      // Recompute zone buckets inside the selected timeframe so zone chart + monthly chart match!
      const windowedZoneMap = new Map<
        string,
        {
          area: string;
          ordersCount: number;
          traysSold: number;
          eggsRevenue: number;
          transportRevenue: number;
          totalRevenue: number;
          retailOrders: number;
          institutionOrders: number;
        }
      >();
      let wOrders = 0;
      let wTrays = 0;
      let wEggsRev = 0;
      let wTransportRev = 0;
      let wPaid = 0;

      for (const row of windowedOrders) {
        const areaName = String(row.area || 'Mombasa Island').trim() || 'Mombasa Island';
        const trays = Number(row.trays || 0);
        const eggsSub = Number(row.eggs_subtotal || 0);
        const transport = resolveOrderTransportFee(row.transport_fee, areaName);
        const billTotal = eggsSub + transport;
        const paid = Number(row.paid_amount || 0);
        const isInstitution = row.customer_type === 'institution';

        wOrders += 1;
        wTrays += trays;
        wEggsRev += eggsSub;
        wTransportRev += transport;
        wPaid += paid;

        const z = windowedZoneMap.get(areaName) || {
          area: areaName,
          ordersCount: 0,
          traysSold: 0,
          eggsRevenue: 0,
          transportRevenue: 0,
          totalRevenue: 0,
          retailOrders: 0,
          institutionOrders: 0,
        };
        z.ordersCount += 1;
        z.traysSold += trays;
        z.eggsRevenue += eggsSub;
        z.transportRevenue += transport;
        z.totalRevenue += billTotal;
        if (isInstitution) z.institutionOrders += 1;
        else z.retailOrders += 1;
        windowedZoneMap.set(areaName, z);
      }

      const wTotalRev = wEggsRev + wTransportRev;

      // Merge canonical Mombasa zones + any extra custom area names from orders
      const knownAreaMap = new Map(MOMBASA_DELIVERY_AREAS.map((z) => [z.area, z]));
      const allAreaNames = Array.from(
        new Set([
          ...MOMBASA_DELIVERY_AREAS.map((z) => z.area),
          ...Array.from(windowedZoneMap.keys()),
        ])
      );

      const deliveryZones = allAreaNames
        .map((areaName) => {
          const meta = knownAreaMap.get(areaName);
          const stat = windowedZoneMap.get(areaName);
          const ordersCount = stat?.ordersCount || 0;
          const traysSold = stat?.traysSold || 0;
          const eggsRevenue = stat?.eggsRevenue || 0;
          const transportRevenue = stat?.transportRevenue || 0;
          const totalRevenue = stat?.totalRevenue || 0;
          return {
            area: areaName,
            deliveryFee: meta?.fee ?? resolveOrderTransportFee(null, areaName),
            etaHours: meta?.etaHours ?? 'Same day',
            ordersCount,
            traysSold,
            eggsRevenue,
            transportRevenue,
            totalRevenue,
            retailOrders: stat?.retailOrders || 0,
            institutionOrders: stat?.institutionOrders || 0,
            orderSharePct: wOrders > 0 ? Math.round((ordersCount / wOrders) * 1000) / 10 : 0,
            traySharePct: wTrays > 0 ? Math.round((traysSold / wTrays) * 1000) / 10 : 0,
            revenueSharePct: wTotalRev > 0 ? Math.round((totalRevenue / wTotalRev) * 1000) / 10 : 0,
          };
        })
        .sort((a, b) => {
          if (b.ordersCount !== a.ordersCount) return b.ordersCount - a.ordersCount;
          if (b.totalRevenue !== a.totalRevenue) return b.totalRevenue - a.totalRevenue;
          return a.deliveryFee - b.deliveryFee;
        });

      const activeZones = deliveryZones.filter((z) => z.ordersCount > 0);
      const topZoneByOrders =
        activeZones.length > 0
          ? [...activeZones].sort((a, b) =>
              b.ordersCount !== a.ordersCount ? b.ordersCount - a.ordersCount : b.traysSold - a.traysSold
            )[0]
          : null;
      const topMonth =
        monthlyTrends.length > 0
          ? [...monthlyTrends].sort((a, b) => b.totalRevenue - a.totalRevenue)[0]
          : null;

      res.json({
        filters: { timeframe, segment, statusScope },
        summary: {
          totalOrders: wOrders,
          totalTrays: wTrays,
          totalEggs: wTrays * 30,
          eggsRevenue: wEggsRev,
          transportRevenue: wTransportRev,
          totalRevenue: wTotalRev,
          paymentsCollected: wPaid,
          avgOrderValue: wOrders > 0 ? Math.round(wTotalRev / wOrders) : 0,
          activeZonesCount: activeZones.length,
          coverageZonesCount: deliveryZones.length,
          topZone: topZoneByOrders
            ? {
                area: topZoneByOrders.area,
                ordersCount: topZoneByOrders.ordersCount,
                traysSold: topZoneByOrders.traysSold,
                totalRevenue: topZoneByOrders.totalRevenue,
                orderSharePct: topZoneByOrders.orderSharePct,
              }
            : null,
          topMonth:
            topMonth && topMonth.totalRevenue > 0
              ? {
                  monthKey: topMonth.monthKey,
                  monthLabel: topMonth.monthLabel,
                  totalRevenue: topMonth.totalRevenue,
                  traysSold: topMonth.traysSold,
                  ordersCount: topMonth.ordersCount,
                }
              : null,
          lifetimeTotalOrders: totalOrders,
          lifetimeTotalTrays: totalTrays,
          lifetimeTotalRevenue: totalEggsRevenue + totalTransportRevenue,
          lifetimePaymentsCollected: totalPaymentsCollected,
        },
        monthlyTrends,
        deliveryZones,
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  }
);

function sanitizeCsvCell(val: unknown): string {
  const raw = val === null || val === undefined ? '' : String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function buildCsvRow(cells: unknown[]): string {
  return cells.map(sanitizeCsvCell).join(',');
}

app.get(
  '/api/reports/export-datasets.csv',
  requireAnyPerm(['orders:read', 'dispatch:read', 'accounts:read']),
  (req: AuthedRequest, res) => {
    try {
      const dataset = String(req.query.dataset || 'all').toLowerCase();
      const orders = ordersList({}) as Array<Record<string, any>>;
      const currentStock = stockOnHand() as Array<Record<string, any>>;
      const movements = queryAll<Record<string, any>>(
        `SELECT m.id, p.name AS product_name, m.movement, m.quantity, m.unit_cost,
                s.name AS supplier_name, m.moved_on, m.note
         FROM stock_movements m
         JOIN products p ON p.id = m.product_id
         LEFT JOIN suppliers s ON s.id = m.supplier_id
         ORDER BY m.id DESC`
      );

      const lines: string[] = [];

      if (dataset === 'all' || dataset === 'orders') {
        lines.push(buildCsvRow(['LYMBO VENTURES - CURRENT ORDERS DATASET', `Exported At: ${nowStr()}`]));
        lines.push(
          buildCsvRow([
            'Order Number',
            'Order Date',
            'Status',
            'Customer Name',
            'Customer Type',
            'Mombasa Zone',
            'Trays',
            'Eggs Subtotal (KES)',
            'Transport Fee (KES)',
            'Total Bill (KES)',
            'Amount Paid (KES)',
            'Balance Due (KES)',
            'M-Pesa Code',
            'Dispatch Cleared',
            'Invoice Number',
            'Delivery Note',
            'Approved By',
            'Approved At',
          ])
        );
        for (const o of orders) {
          lines.push(
            buildCsvRow([
              o.order_number,
              o.order_date,
              o.status,
              o.customer,
              o.customer_type,
              o.customer_area || '',
              o.trays,
              o.eggs_subtotal,
              o.transport_fee,
              o.total,
              o.paid,
              o.balance,
              o.mpesa_transaction_code || '',
              o.dispatch_cleared ? 'Yes' : 'No',
              o.invoice_number || '',
              o.delivery_note_no || '',
              o.approved_by || '',
              o.approved_at || '',
            ])
          );
        }
      }

      if (dataset === 'all') {
        lines.push('');
      }

      if (dataset === 'all' || dataset === 'inventory') {
        lines.push(buildCsvRow(['LYMBO VENTURES - CURRENT COLD-ROOM INVENTORY', `Exported At: ${nowStr()}`]));
        lines.push(buildCsvRow(['Product ID', 'Product Name', 'Unit', 'Current Stock On Hand (Trays)']));
        for (const s of currentStock) {
          lines.push(buildCsvRow([s.product_id, s.name, s.unit, s.in_stock]));
        }
        lines.push('');
        lines.push(buildCsvRow(['LYMBO VENTURES - STOCK MOVEMENTS LEDGER']));
        lines.push(
          buildCsvRow([
            'Movement ID',
            'Product Name',
            'Movement Type',
            'Quantity (Trays)',
            'Unit Cost (KES)',
            'Supplier',
            'Moved On',
            'Note',
          ])
        );
        for (const m of movements) {
          lines.push(
            buildCsvRow([
              m.id,
              m.product_name,
              m.movement,
              m.quantity,
              m.unit_cost ?? '',
              m.supplier_name || '',
              m.moved_on || '',
              m.note || '',
            ])
          );
        }
      }

      const csvContent = lines.join('\r\n');
      const dateSlug = todayStr();
      audit(
        'REPORT_EXPORTED',
        null,
        `orders-inventory-csv:${dataset}`,
        'reports',
        { ordersCount: orders.length, stockProductsCount: currentStock.length, movementsCount: movements.length },
        req.actor
      );

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="lymbo-orders-inventory-${dateSlug}.csv"`
      );
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.status(200).send(csvContent);
    } catch (err) {
      handleSqliteError(res, err);
    }
  }
);

app.get(
  '/api/reports/daily-summary',
  requireAnyPerm(['orders:read', 'accounts:read', 'dispatch:read']),
  (req, res) => {
    try {
      const reportDate = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
      const thresholdRaw = req.query.threshold !== undefined ? Number(req.query.threshold) : undefined;
      const report = compileDailySummaryReport({
        reportDate,
        lowStockThresholdOverride:
          thresholdRaw !== undefined && Number.isFinite(thresholdRaw) ? thresholdRaw : undefined,
      });
      const recentDispatches = queryAll<{
        id: number;
        recipient_email: string;
        status: string;
        error_message: string | null;
        sent_at: string;
      }>(
        `SELECT id, recipient_email, status, error_message, sent_at
         FROM email_logs
         WHERE email_type = 'daily_admin_summary'
         ORDER BY id DESC
         LIMIT 12`
      );
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.json({
        report,
        recentDispatches,
        transport: getEmailTransportStatus(),
      });
    } catch (err) {
      handleSqliteError(res, err);
    }
  }
);

app.get(
  '/api/reports/daily-summary.pdf',
  requireAnyPerm(['orders:read', 'accounts:read', 'dispatch:read']),
  (req: AuthedRequest, res) => {
    try {
      const reportDate = typeof req.query.date === 'string' ? req.query.date.trim() : undefined;
      const thresholdRaw = req.query.threshold !== undefined ? Number(req.query.threshold) : undefined;
      const inline = req.query.inline === '1' || req.query.inline === 'true';
      const report = compileDailySummaryReport({
        reportDate,
        lowStockThresholdOverride:
          thresholdRaw !== undefined && Number.isFinite(thresholdRaw) ? thresholdRaw : undefined,
      });
      const pdf = generateDailySummaryPdf(report);

      audit(
        'DAILY_SUMMARY_PDF_DOWNLOADED',
        report.reportDate,
        pdf.filename,
        'reports',
        {
          todaySales: report.sales.todayTotalSales,
          pendingOrdersCount: report.pendingOrders.count,
          lowStockAlerts: report.inventory.alertCount,
          bytes: pdf.buffer.length,
        },
        req.actor
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader(
        'Content-Disposition',
        `${inline ? 'inline' : 'attachment'}; filename="${pdf.filename}"`
      );
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.status(200).send(pdf.buffer);
    } catch (err) {
      handleSqliteError(res, err);
    }
  }
);

app.put('/api/reports/daily-summary/settings', requireSuperAdmin, (req: AuthedRequest, res) => {
  try {
    const body = req.body || {};
    const enabled = body.enabled !== undefined ? Boolean(body.enabled) : undefined;

    let sendHourEat: number | undefined;
    if (body.sendHourEat !== undefined) {
      const h = Number(body.sendHourEat);
      if (!Number.isInteger(h) || h < 0 || h > 23) {
        res.status(400).json({ error: 'Send hour must be an integer between 0 and 23 (EAT).' });
        return;
      }
      sendHourEat = h;
    }

    let sendMinuteEat: number | undefined;
    if (body.sendMinuteEat !== undefined) {
      const m = Number(body.sendMinuteEat);
      if (!Number.isInteger(m) || m < 0 || m > 59) {
        res.status(400).json({ error: 'Send minute must be an integer between 0 and 59.' });
        return;
      }
      sendMinuteEat = m;
    }

    let lowStockThreshold: number | undefined;
    if (body.lowStockThreshold !== undefined) {
      const t = Number(body.lowStockThreshold);
      if (!Number.isInteger(t) || t < 1 || t > 10000) {
        res.status(400).json({ error: 'Low-stock safety threshold must be between 1 and 10,000 trays.' });
        return;
      }
      lowStockThreshold = t;
    }

    let recipientEmails: string[] | undefined;
    if (body.recipientEmails !== undefined) {
      const rawList: unknown[] = Array.isArray(body.recipientEmails)
        ? body.recipientEmails
        : String(body.recipientEmails || '')
            .split(/[\s,;]+/)
            .filter(Boolean);
      const cleanList: string[] = Array.from(
        new Set<string>(rawList.map((e: unknown) => String(e).trim().toLowerCase()).filter(Boolean))
      );
      if (cleanList.length === 0 || cleanList.some((e: string) => !isValidDeliveryEmail(e))) {
        res.status(400).json({
          error: 'Provide at least one valid admin email address (comma-separated).',
        });
        return;
      }
      recipientEmails = cleanList;
    }

    const includePdfAttachment =
      body.includePdfAttachment !== undefined ? Boolean(body.includePdfAttachment) : undefined;

    const updated = updateDailySummarySettings({
      enabled,
      sendHourEat,
      sendMinuteEat,
      recipientEmails,
      lowStockThreshold,
      includePdfAttachment,
      updatedBy: req.actor?.name || req.actor?.email || SUPER_ADMIN_EMAIL,
    });

    audit(
      'DAILY_SUMMARY_SETTINGS_UPDATED',
      1,
      'daily_summary_settings',
      'reports',
      {
        enabled: updated.enabled,
        sendTimeEat: `${String(updated.sendHourEat).padStart(2, '0')}:${String(updated.sendMinuteEat).padStart(2, '0')}`,
        lowStockThreshold: updated.lowStockThreshold,
        recipientsCount: updated.recipientEmails.length,
        includePdfAttachment: updated.includePdfAttachment,
      },
      req.actor
    );

    res.json({ ok: true, settings: updated });
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.post('/api/reports/daily-summary/send', requireSuperAdmin, async (req: AuthedRequest, res) => {
  try {
    const body = req.body || {};
    let recipientsOverride: string[] | undefined;
    if (body.recipients !== undefined) {
      const rawList: unknown[] = Array.isArray(body.recipients)
        ? body.recipients
        : String(body.recipients || '')
            .split(/[\s,;]+/)
            .filter(Boolean);
      const cleanList: string[] = Array.from(
        new Set<string>(rawList.map((e: unknown) => String(e).trim().toLowerCase()).filter(Boolean))
      );
      if (cleanList.some((e: string) => !isValidDeliveryEmail(e))) {
        res.status(400).json({ error: 'All admin recipient email addresses must be valid.' });
        return;
      }
      if (cleanList.length > 0) {
        recipientsOverride = cleanList;
      }
    }

    const reportDate =
      typeof body.reportDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.reportDate.trim())
        ? body.reportDate.trim()
        : undefined;

    const outcome = await sendDailySummaryEmails({
      actor: req.actor,
      trigger: 'manual',
      recipientsOverride,
      reportDate,
    });

    const recentDispatches = queryAll<{
      id: number;
      recipient_email: string;
      status: string;
      error_message: string | null;
      sent_at: string;
    }>(
      `SELECT id, recipient_email, status, error_message, sent_at
       FROM email_logs
       WHERE email_type = 'daily_admin_summary'
       ORDER BY id DESC
       LIMIT 12`
    );

    res.json({
      ...outcome,
      recentDispatches,
      transport: getEmailTransportStatus(),
    });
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
      '(LOWER(COALESCE(action, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(actor_name, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(target_name, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(resource, \'\')) LIKE LOWER(?) OR LOWER(COALESCE(details, \'\')) LIKE LOWER(?))'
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

app.get('/api/audit-logs', requireSuperAdmin, (req, res) => {
  try {
    const rawLimit = Number(req.query.limit || 150);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.trunc(rawLimit), 1), 1000) : 150;
    res.json(queryAuditRows(req.query, limit));
  } catch (err) {
    handleSqliteError(res, err);
  }
});

app.get('/api/audit-logs/export', requireSuperAdmin, (req: AuthedRequest, res) => {
  try {
    const rowsOut = queryAuditRows(req.query, 100_000);
    audit('REPORT_EXPORTED', null, 'audit-logs', 'audit', { rows: rowsOut.length }, req.actor);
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
    const baseDir = path.resolve(BACKUP_DIR);
    const filePath = path.resolve(baseDir, path.basename(String(row.filename || '')));
    if (!filePath.startsWith(baseDir + path.sep) || !fs.existsSync(filePath)) {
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
      console.log(`Lymbo Ventures server running on http://${HOST}:${PORT} (today: ${todayStr()})`);
      // Check live Gmail SMTP readiness asynchronously without delaying server boot
      void verifySmtpConnection().catch(() => {});
      startDailySummaryScheduler();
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
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });

    const httpServer = app.listen(PORT, HOST, () => {
      console.log(`Lymbo Ventures server running on http://${HOST}:${PORT} (today: ${todayStr()})`);
      void verifySmtpConnection().catch(() => {});
      startDailySummaryScheduler();
    });
    httpServer.on('error', (err: NodeJS.ErrnoException) => {
      console.error(`HTTP server error on ${HOST}:${PORT}:`, err.message);
      process.exit(1);
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start Lymbo Ventures server:', err);
  process.exit(1);
});
