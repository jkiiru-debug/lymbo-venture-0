import crypto from 'node:crypto';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import type { NextFunction, Request, Response } from 'express';
import {
  audit,
  auditSecurityAlert,
  authenticateCustomerRequest,
  authenticateRequest,
  currentPrice,
  execRun,
  hasPerm,
  isSuperAdminActor,
  nowStr,
  queryAll,
  queryOne,
  SUPER_ADMIN_EMAIL,
  verifySessionSuperAdmin,
  type ActorContext,
  type CatalogSkuPriceRecord,
  type CustomerAccountContext,
  type PushNotificationRecord,
  type PushSubscriptionRecord,
} from '../db/lymboSqlite.ts';
import { errorTracker, logger } from '../utils/logger.ts';

export const SESSION_COOKIE = 'lymbo_session';
export const CUSTOMER_SESSION_COOKIE = 'lymbo_customer_session';
export const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

let cachedDevSessionSecret: string | null = null;

export function resolveSessionSecret(): string {
  const configured = String(process.env.SESSION_SECRET || '').trim();
  const isPlaceholder =
    !configured ||
    configured === 'SET_RANDOM_SESSION_SECRET' ||
    configured.startsWith('change-me') ||
    configured.length < 16;

  if (!isPlaceholder) {
    return configured;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'Missing or placeholder SESSION_SECRET in production. Set a cryptographically random SESSION_SECRET (>= 32 chars) in environment variables.'
    );
  }

  if (!cachedDevSessionSecret) {
    cachedDevSessionSecret = crypto.randomBytes(32).toString('hex');
    if (process.env.VITEST !== 'true') {
      logger.warn('SESSION_SECRET not set; using ephemeral in-memory secret for development');
    }
  }
  return cachedDevSessionSecret;
}

export interface AuthedRequest extends Request {
  actor?: ActorContext;
}

export interface CustomerAuthedRequest extends Request {
  customer?: CustomerAccountContext;
}

export function isHttpsRequest(req: Request): boolean {
  const xfProto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  return req.secure || xfProto.split(',').some((p) => p.trim() === 'https');
}

export function getSessionCookieOptions(req: Request, maxAge?: number) {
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

export function setSessionCookie(req: Request, res: Response, token: string, sessionMinutes = 30): void {
  res.cookie(SESSION_COOKIE, token, getSessionCookieOptions(req, sessionMinutes * 60 * 1000));
}

export function clearSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, getSessionCookieOptions(req));
}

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

export function resolveClientIp(req: Request): string {
  const forwardedIp = extractForwardedForIp(req.headers.forwarded);
  if (forwardedIp) return forwardedIp;
  const xff = req.headers['x-forwarded-for'];
  const xffFirst = typeof xff === 'string' ? xff.split(',')[0].trim() : '';
  return xffFirst || req.ip || req.socket.remoteAddress || '127.0.0.1';
}

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(resolveClientIp(req)),
  message: { error: 'Too many authentication requests from this IP. Please try again shortly.' },
});

export function getClientMeta(req: Request): { ip: string; ua: string } {
  const ip = resolveClientIp(req) || 'unknown';
  const ua = String(req.headers['user-agent'] || '').slice(0, 200);
  return { ip, ua };
}

export function resolveActor(req: Request): ActorContext | null {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : undefined;
  const cookieToken = typeof req.cookies?.[SESSION_COOKIE] === 'string' ? req.cookies[SESSION_COOKIE] : undefined;
  const apiKey = typeof req.headers['x-api-key'] === 'string' ? req.headers['x-api-key'] : undefined;
  const actor = authenticateRequest(authHeader, cookieToken, apiKey);
  if (!actor) return null;
  const meta = getClientMeta(req);
  return { ...actor, ip: meta.ip, ua: meta.ua };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const actor = resolveActor(req);
  if (!actor) {
    res.status(401).json({ error: 'Log in first (Authorization: Bearer <token> or session cookie)' });
    return;
  }
  req.actor = actor;
  next();
}

export function resolveCustomer(req: Request): CustomerAccountContext | null {
  const headerToken =
    typeof req.headers['x-customer-token'] === 'string' ? req.headers['x-customer-token'] : undefined;
  const cookieToken =
    typeof req.cookies?.[CUSTOMER_SESSION_COOKIE] === 'string'
      ? req.cookies[CUSTOMER_SESSION_COOKIE]
      : undefined;
  return authenticateCustomerRequest(headerToken, cookieToken);
}

export function requireCustomerAuth(req: CustomerAuthedRequest, res: Response, next: NextFunction): void {
  const customer = resolveCustomer(req);
  if (!customer) {
    res.status(401).json({ error: 'Please sign in to your customer account to view your order history' });
    return;
  }
  req.customer = customer;
  next();
}

export function requirePerm(perm: string) {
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

export function requireAnyPerm(perms: string[]) {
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

export function requireSuperAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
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

export function adminConfigGuard(req: AuthedRequest, res: Response, next: NextFunction): void {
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

export function handleSqliteError(res: Response, err: unknown): void {
  const msg = String((err as Error)?.message || 'Database error');
  if (msg.includes('UNIQUE') || msg.includes('CHECK') || msg.includes('FOREIGN KEY') || msg.includes('NOT NULL')) {
    res.status(400).json({ error: `Database rule failed: ${msg}` });
    return;
  }
  errorTracker.captureException(err, { statusCode: 500 });
  res.status(500).json({ error: 'Server error' });
}

export const PRICE_DROP_SKU_LABELS: Record<string, string> = {
  'all-eggs': 'All Mombasa Egg Trays',
  'grade-a-retail-tray': 'Grade A Farm Egg Tray (30 Eggs)',
  'jumbo-lpo-tray': 'Extra-Large Hotel & School Tray (30s)',
  'kienyeji-free-range': 'Kienyeji Free-Range Egg Tray (30s)',
  'bulk-12-tray-crate': '12-Tray Cushioned Fleet Pack (360 Eggs)',
};

export const EGG_GRADE_CATALOG_LABELS: Record<string, string> = {
  'grade-a-retail-tray': 'Grade A Farm Egg Tray (30 Eggs)',
  'jumbo-lpo-tray': 'Extra-Large Hotel & School Tray (30s)',
  'kienyeji-free-range': 'Kienyeji Free-Range Egg Tray (30s)',
  'bulk-12-tray-crate': '12-Tray Cushioned Fleet Pack (360 Eggs)',
  'all-eggs': 'All Mombasa Egg Grades',
};

export const VALID_PUSH_EGG_GRADES = new Set(Object.keys(EGG_GRADE_CATALOG_LABELS));
export const pushSseClients = new Set<Response>();

export function safeJsonStringArray(raw: string | null | undefined, fallback: string[]): string[] {
  try {
    const parsed = JSON.parse(String(raw || '[]'));
    return Array.isArray(parsed) ? parsed.map((v) => String(v)) : fallback;
  } catch {
    return fallback;
  }
}

export function formatPushSubscriptionRow(row: PushSubscriptionRecord) {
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

export function formatPushNotificationRow(row: PushNotificationRecord) {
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

export function createAndBroadcastPushNotification(params: {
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

export function broadcastPricingUpdateEvent(payload: {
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

export function getLiveCatalogPricingPayload() {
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

export { audit };
