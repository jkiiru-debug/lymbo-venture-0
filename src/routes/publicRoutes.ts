import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import {
  audit,
  currentPrice,
  customerOrdersList,
  CUSTOMER_SESSION_MINUTES,
  execRun,
  generateUniqueCustomerReferralCode,
  getDb,
  MOMBASA_DELIVERY_AREAS,
  nextNumber,
  normalizeMpesaTransactionCode,
  nowStr,
  orderDetail,
  queryAll,
  queryOne,
  resolveOrderTransportFee,
  sanitizeTestimonialPhotoUrl,
  sha256Hex,
  stockOnHand,
  verifyPassword,
  hashPassword,
  DUMMY_HASH,
  type CustomerAccountContext,
  type PushNotificationRecord,
  type PushSubscriptionRecord,
  type SeasonalOfferRecord,
  type TestimonialRecord,
} from '../db/lymboSqlite.ts';
import { extractSafeUserPhone, parseKenyanMobilePhone, type PhoneHolderLike } from '../utils/kenyanPhone.ts';
import { WEBSITE_SENDER_EMAIL } from '../services/emailService.ts';
import {
  authRateLimiter,
  CUSTOMER_SESSION_COOKIE,
  EMAIL_RE,
  formatPushNotificationRow,
  formatPushSubscriptionRow,
  getClientMeta,
  getLiveCatalogPricingPayload,
  getSessionCookieOptions,
  handleSqliteError,
  PRICE_DROP_SKU_LABELS,
  pushSseClients,
  requireCustomerAuth,
  resolveCustomer,
  VALID_PUSH_EGG_GRADES,
  type CustomerAuthedRequest,
} from './routeContext.ts';

function maskPublicPhone(raw: unknown): string | null {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (s.length <= 4) return '****';
  return `${s.slice(0, 4)}****${s.slice(-3)}`;
}

export function formatTestimonialRow(row: TestimonialRecord) {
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

export function formatSeasonalOfferRow(row: SeasonalOfferRecord) {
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

export function createPublicRouter(): Router {
  const router = Router();

  router.get('/api/public/catalog', (_req, res) => {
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

  router.post('/api/public/stock-alerts', authRateLimiter, (req, res) => {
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

  router.post('/api/public/price-drop-alerts', authRateLimiter, (req, res) => {
    try {
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const rawPhoneInput = body?.phone ?? extractSafeUserPhone(body?.user as PhoneHolderLike | null | undefined);
      const requestedSku = body?.skuId ?? body?.sku_id ?? 'all-eggs';
      const requestedMinDrop = body?.minDropKes ?? body?.min_drop_kes ?? 20;

      const parsedPhone = parseKenyanMobilePhone(rawPhoneInput);
      if ('error' in parsedPhone) {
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

  router.get('/api/public/push-stream', (req, res) => {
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

  router.get('/api/public/push-notifications', (_req, res) => {
    try {
      const rows = queryAll<PushNotificationRecord>(
        'SELECT * FROM push_notifications ORDER BY id DESC LIMIT 20'
      );
      res.json({ notifications: rows.map(formatPushNotificationRow) });
    } catch (err) {
      handleSqliteError(res, err);
    }
  });

  router.get('/api/public/push-subscriptions', (req, res) => {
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

  router.post('/api/public/push-subscriptions', authRateLimiter, (req, res) => {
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
      const activeInt = isActive ? 1 : 0;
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

  router.delete('/api/public/push-subscriptions/:clientToken', (req, res) => {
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

  router.get('/api/public/orders', authRateLimiter, (req, res) => {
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

      const params: unknown[] = [];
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
      const list = queryAll<Record<string, unknown>>(sql, ...params).map((r) => {
        const areaMeta = MOMBASA_DELIVERY_AREAS.find(
          (a) => a.area.toLowerCase() === String(r.area || '').toLowerCase()
        );
        const eggsSubtotal = Number(r.eggs_subtotal || 0);
        const transportFee = resolveOrderTransportFee(r.transport_fee as number | null, r.area as string | null);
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

  router.post('/api/public/orders/mpesa-code', authRateLimiter, (req, res) => {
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

  router.post('/api/public/orders', authRateLimiter, (req, res) => {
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
        const existingCust = signedCustomer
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

  router.post('/api/public/tickets', authRateLimiter, (req, res) => {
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

  router.get('/api/public/seasonal-offers', (_req, res) => {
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

  router.get('/api/public/testimonials', (_req, res) => {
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

  router.post('/api/public/smart-status-optin', authRateLimiter, (req, res) => {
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

  // Customer Auth & Account Routes
  router.post('/api/customer/register', authRateLimiter, (req, res) => {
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

  router.post('/api/customer/login', authRateLimiter, (req, res) => {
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

  router.post('/api/customer/logout', (req, res) => {
    const customer = resolveCustomer(req);
    if (customer?.tokenHash) {
      execRun('DELETE FROM customer_sessions WHERE token_hash = ?', customer.tokenHash);
    }
    res.clearCookie(CUSTOMER_SESSION_COOKIE, getSessionCookieOptions(req));
    res.status(204).end();
  });

  router.get('/api/customer/me', (req, res) => {
    const customer = resolveCustomer(req);
    if (!customer) {
      res.json({ authenticated: false, customer: null });
      return;
    }
    res.json({ authenticated: true, customer: formatCustomerPayload(customer) });
  });

  router.get('/api/customer/orders', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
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

  router.post('/api/customer/orders/:id/reorder', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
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

  router.put('/api/customer/notifications', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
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

  router.get('/api/customer/referrals', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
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

  router.post('/api/customer/referrals/invite', requireCustomerAuth, (req: CustomerAuthedRequest, res) => {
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

  return router;
}
