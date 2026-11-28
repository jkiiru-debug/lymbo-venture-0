import { Router } from 'express';
import {
  audit,
  execRun,
  getDb,
  nowStr,
  queryAll,
  queryOne,
  sanitizeTestimonialPhotoUrl,
  stockOnHand,
  todayStr,
  type SeasonalOfferRecord,
  type TestimonialRecord,
} from '../db/lymboSqlite.ts';
import { formatSeasonalOfferRow, formatTestimonialRow } from './publicRoutes.ts';
import {
  broadcastPricingUpdateEvent,
  createAndBroadcastPushNotification,
  EGG_GRADE_CATALOG_LABELS,
  getLiveCatalogPricingPayload,
  handleSqliteError,
  PRICE_DROP_SKU_LABELS,
  requireAuth,
  requirePerm,
  VALID_PUSH_EGG_GRADES,
  type AuthedRequest,
} from './routeContext.ts';

export function createAdminContentRouter(): Router {
  const router = Router();

  // ============================================================================
  // ADMIN TESTIMONIAL & PHOTO MANAGEMENT
  // ============================================================================
  router.get('/api/admin/testimonials', requireAuth, requirePerm('support:read'), (_req, res) => {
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

  router.post('/api/admin/testimonials', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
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

  router.delete('/api/admin/testimonials/:id/photo', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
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

  router.delete('/api/admin/testimonials/:id', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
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
  router.get('/api/admin/seasonal-offers', requireAuth, requirePerm('support:read'), (_req, res) => {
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

  router.post('/api/admin/seasonal-offers', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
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

  router.put('/api/admin/seasonal-offers/:id', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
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

  router.delete('/api/admin/seasonal-offers/:id', requireAuth, requirePerm('support:edit'), (req: AuthedRequest, res) => {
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
  // ADMIN LIVE STOREFRONT, ORDER PRICING & PUSH ALERTS MANAGEMENT
  // ============================================================================
  router.get('/api/admin/price-drop-alerts', requirePerm('orders:read'), (_req, res) => {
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

  router.get('/api/admin/pricing', requirePerm('orders:read'), (_req, res) => {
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

  router.put('/api/admin/pricing', requirePerm('orders:edit'), (req: AuthedRequest, res) => {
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

  router.post('/api/admin/push-alerts/broadcast', requirePerm('dispatch:create'), (req: AuthedRequest, res) => {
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

  return router;
}
