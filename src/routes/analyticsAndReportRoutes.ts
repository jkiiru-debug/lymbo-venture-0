import { Router, type RequestHandler, type Response } from 'express';
import {
  MOMBASA_DELIVERY_AREAS,
  SUPER_ADMIN_EMAIL,
  audit,
  nowStr,
  ordersList,
  queryAll,
  queryOne,
  resolveOrderTransportFee,
  stockOnHand,
  syncInvoices,
  todayStr,
  updateDailySummarySettings,
  type ActorContext,
} from '../db/lymboSqlite.ts';
import { getEmailTransportStatus, isValidDeliveryEmail } from '../services/emailService.ts';
import {
  compileDailySummaryReport,
  generateDailySummaryPdf,
  sendDailySummaryEmails,
} from '../services/dailySummaryService.ts';
import { buildCsvRow } from '../utils/csv.ts';
import { dailySummarySettingsSchema, validateBody } from '../validation/schemas.ts';

export interface AnalyticsReportRouteDeps {
  requirePerm: (perm: string) => RequestHandler;
  requireAnyPerm: (perms: string[]) => RequestHandler;
  requireSuperAdmin: RequestHandler;
  handleSqliteError: (res: Response, err: unknown) => void;
}

interface ReqWithActor {
  actor?: ActorContext;
}

export function createAnalyticsAndReportRouter(deps: AnalyticsReportRouteDeps): Router {
  const router = Router();
  const { requirePerm, requireAnyPerm, requireSuperAdmin, handleSqliteError } = deps;

  router.get('/api/reports/summary', requirePerm('accounts:read'), (_req, res) => {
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
        queryOne<{ v: number }>(
          "SELECT COALESCE(SUM(quantity * COALESCE(unit_cost, 0)), 0) AS v FROM stock_movements WHERE movement = 'purchase'"
        )?.v || 0;
      const expenses = queryOne<{ v: number }>('SELECT COALESCE(SUM(amount), 0) AS v FROM expenses')?.v || 0;
      const overdue = queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM invoices WHERE status = 'Overdue'")?.n || 0;
      const openTickets =
        queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM support_tickets WHERE status != 'Resolved'")?.n || 0;
      const shipmentsInProgress =
        queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM shipments WHERE status != 'Delivered'")?.n || 0;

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

  router.get('/api/reports/balances', requirePerm('accounts:read'), (_req, res) => {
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

  router.get('/api/reports/lpo', requirePerm('accounts:read'), (_req, res) => {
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

  router.get('/api/reports/by-area', requirePerm('accounts:read'), (_req, res) => {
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

  router.get(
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
        }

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

        const windowMonthKeys = new Set(monthlyTrends.map((m) => m.monthKey));
        const windowedOrders = rawOrders.filter((r) => {
          const mKey = /^\d{4}-\d{2}/.test(String(r.order_date || ''))
            ? String(r.order_date).slice(0, 7)
            : nowYm;
          return windowMonthKeys.has(mKey);
        });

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

  router.get(
    '/api/reports/export-datasets.csv',
    requireAnyPerm(['orders:read', 'dispatch:read', 'accounts:read']),
    (req, res) => {
      const authedReq = req as ReqWithActor;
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
          authedReq.actor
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

  router.get(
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

  router.get(
    '/api/reports/daily-summary.pdf',
    requireAnyPerm(['orders:read', 'accounts:read', 'dispatch:read']),
    (req, res) => {
      const authedReq = req as ReqWithActor;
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
          authedReq.actor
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

  router.put(
    '/api/reports/daily-summary/settings',
    requireSuperAdmin,
    validateBody(dailySummarySettingsSchema),
    (req, res) => {
      const authedReq = req as ReqWithActor;
      try {
        const body = req.body || {};
        const enabled = body.enabled !== undefined ? Boolean(body.enabled) : undefined;
        const sendHourEat = body.sendHourEat !== undefined ? Number(body.sendHourEat) : undefined;
        const sendMinuteEat = body.sendMinuteEat !== undefined ? Number(body.sendMinuteEat) : undefined;
        const lowStockThreshold =
          body.lowStockThreshold !== undefined ? Number(body.lowStockThreshold) : undefined;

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
          updatedBy: authedReq.actor?.name || authedReq.actor?.email || SUPER_ADMIN_EMAIL,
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
          authedReq.actor
        );

        res.json({ ok: true, settings: updated });
      } catch (err) {
        handleSqliteError(res, err);
      }
    }
  );

  router.post('/api/reports/daily-summary/send', requireSuperAdmin, async (req, res) => {
    const authedReq = req as ReqWithActor;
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
        actor: authedReq.actor,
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

  return router;
}
