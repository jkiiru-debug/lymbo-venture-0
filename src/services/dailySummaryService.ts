import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  audit,
  getDailySummarySettings,
  ordersList,
  queryAll,
  queryOne,
  recordDailySummaryRun,
  recordEmailAuditLog,
  recordEmailLog,
  sendOutboxEmail,
  stockOnHand,
  type ActorContext,
  type DailySummarySettingsPublic,
} from '../db/lymboSqlite.ts';
import {
  dispatchEmailMessage,
  isValidDeliveryEmail,
  resolveConfiguredFromEmail,
  WEBSITE_SENDER_EMAIL,
} from './emailService.ts';

export interface DailySummaryOrderRow {
  id: number;
  orderNumber: string;
  orderDate: string;
  status: string;
  customerName: string;
  customerType: string;
  area: string;
  trays: number;
  eggsSubtotal: number;
  transportFee: number;
  totalBill: number;
  paid: number;
  balance: number;
  mpesaCode: string | null;
  dispatchCleared: boolean;
}

export interface DailySummaryStockItem {
  productId: number;
  name: string;
  unit: string;
  inStock: number;
  threshold: number;
  deficit: number;
  severity: 'out' | 'critical' | 'low' | 'ok';
}

export interface DailySummaryZoneRow {
  area: string;
  ordersCount: number;
  traysSold: number;
  totalSales: number;
}

export interface DailySummaryStockMovementRow {
  id: number;
  productName: string;
  movement: string;
  quantity: number;
  movedOn: string;
  note: string | null;
}

export interface DailySummaryReport {
  reportDate: string;
  generatedAtIso: string;
  generatedAtEatLabel: string;
  lowStockThreshold: number;
  sales: {
    todayOrdersCount: number;
    todayTraysSold: number;
    todayEggsRevenue: number;
    todayTransportRevenue: number;
    todayTotalSales: number;
    todayPaymentsCollected: number;
    mtdOrdersCount: number;
    mtdTraysSold: number;
    mtdTotalSales: number;
    mtdPaymentsCollected: number;
    lifetimeOrdersCount: number;
    lifetimeTotalSales: number;
    outstandingReceivables: number;
    topZones: DailySummaryZoneRow[];
  };
  pendingOrders: {
    count: number;
    totalTrays: number;
    totalValue: number;
    awaitingMpesaCount: number;
    items: DailySummaryOrderRow[];
  };
  inventory: {
    totalTraysOnHand: number;
    alertCount: number;
    criticalCount: number;
    lowStockAlerts: DailySummaryStockItem[];
    allItems: DailySummaryStockItem[];
    recentMovements: DailySummaryStockMovementRow[];
  };
  settings: DailySummarySettingsPublic;
}

export interface DailySummarySendOutcome {
  ok: boolean;
  trigger: 'manual' | 'scheduled';
  reportDate: string;
  pdfFilename: string;
  pdfBytes: number;
  recipientsAttempted: string[];
  recipientsSucceeded: string[];
  recipientsFailed: Array<{ email: string; error: string }>;
  errorMessage: string | null;
  report: DailySummaryReport;
}

export function getEatClock(date = new Date()): {
  dateEat: string;
  hourEat: number;
  minuteEat: number;
  formattedEat: string;
} {
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(date);

    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const dateEat = `${map.year}-${map.month}-${map.day}`;
    const hourEat = Number(map.hour === '24' ? '0' : map.hour || 0);
    const minuteEat = Number(map.minute || 0);
    const formattedEat = `${dateEat} ${String(hourEat).padStart(2, '0')}:${String(minuteEat).padStart(2, '0')} EAT`;
    return { dateEat, hourEat, minuteEat, formattedEat };
  } catch {
    const iso = date.toISOString();
    return {
      dateEat: iso.slice(0, 10),
      hourEat: date.getUTCHours(),
      minuteEat: date.getUTCMinutes(),
      formattedEat: `${iso.slice(0, 16).replace('T', ' ')} UTC`,
    };
  }
}

export function formatKes(amount: number): string {
  return `KES ${Number(amount || 0).toLocaleString('en-KE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function compileDailySummaryReport(options?: {
  reportDate?: string;
  lowStockThresholdOverride?: number;
}): DailySummaryReport {
  const clock = getEatClock();
  const settings = getDailySummarySettings();
  const reportDate =
    options?.reportDate && /^\d{4}-\d{2}-\d{2}$/.test(options.reportDate)
      ? options.reportDate
      : clock.dateEat;
  const monthPrefix = reportDate.slice(0, 7);
  const threshold =
    options?.lowStockThresholdOverride !== undefined &&
    Number.isFinite(Number(options.lowStockThresholdOverride)) &&
    Number(options.lowStockThresholdOverride) >= 1
      ? Math.trunc(Number(options.lowStockThresholdOverride))
      : settings.lowStockThreshold;

  const allOrders = ordersList({}) as Array<Record<string, any>>;
  const activeOrders = allOrders.filter(
    (o) => String(o.status || '').toLowerCase() !== 'cancelled'
  );

  const todayOrders = activeOrders.filter(
    (o) => String(o.order_date || '').slice(0, 10) === reportDate
  );
  const mtdOrders = activeOrders.filter(
    (o) => String(o.order_date || '').slice(0, 7) === monthPrefix
  );

  const sumOrders = (list: Array<Record<string, any>>) => {
    let trays = 0;
    let eggs = 0;
    let transport = 0;
    let total = 0;
    for (const o of list) {
      trays += Number(o.trays || 0);
      eggs += Number(o.eggs_subtotal || 0);
      transport += Number(o.transport_fee || 0);
      total += Number(o.total || 0);
    }
    return { trays, eggs, transport, total };
  };

  const todaySums = sumOrders(todayOrders);
  const mtdSums = sumOrders(mtdOrders);
  const lifetimeSums = sumOrders(activeOrders);

  const todayPaymentsCollected =
    queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(p.amount), 0) AS total
       FROM payments p
       JOIN orders o ON o.id = p.order_id
       WHERE o.status != 'cancelled' AND substr(p.paid_at, 1, 10) = ?`,
      reportDate
    )?.total ?? 0;

  const mtdPaymentsCollected =
    queryOne<{ total: number }>(
      `SELECT COALESCE(SUM(p.amount), 0) AS total
       FROM payments p
       JOIN orders o ON o.id = p.order_id
       WHERE o.status != 'cancelled' AND substr(p.paid_at, 1, 7) = ?`,
      monthPrefix
    )?.total ?? 0;

  const outstandingReceivables = activeOrders.reduce(
    (acc, o) => acc + Math.max(0, Number(o.balance || 0)),
    0
  );

  // Top Mombasa delivery zones across MTD (or active orders if MTD is empty)
  const zoneSource = mtdOrders.length > 0 ? mtdOrders : activeOrders;
  const zoneMap = new Map<string, DailySummaryZoneRow>();
  for (const o of zoneSource) {
    const area = String(o.customer_area || 'Mombasa Island').trim() || 'Mombasa Island';
    const cur = zoneMap.get(area) || { area, ordersCount: 0, traysSold: 0, totalSales: 0 };
    cur.ordersCount += 1;
    cur.traysSold += Number(o.trays || 0);
    cur.totalSales += Number(o.total || 0);
    zoneMap.set(area, cur);
  }
  const topZones = Array.from(zoneMap.values())
    .sort((a, b) => b.totalSales - a.totalSales || b.ordersCount - a.ordersCount)
    .slice(0, 6);

  // New Pending Orders Queue
  const pendingRows = activeOrders
    .filter((o) => {
      const st = String(o.status || '').toLowerCase();
      return st === 'pending' || st === 'draft';
    })
    .sort((a, b) => Number(b.id) - Number(a.id))
    .map<DailySummaryOrderRow>((o) => ({
      id: Number(o.id),
      orderNumber: String(o.order_number || `ORD-${o.id}`),
      orderDate: String(o.order_date || '').slice(0, 10),
      status: String(o.status || 'pending'),
      customerName: String(o.customer || 'Walk-in Client'),
      customerType: String(o.customer_type || 'retail'),
      area: String(o.customer_area || 'Mombasa Island'),
      trays: Number(o.trays || 0),
      eggsSubtotal: Number(o.eggs_subtotal || 0),
      transportFee: Number(o.transport_fee || 0),
      totalBill: Number(o.total || 0),
      paid: Number(o.paid || 0),
      balance: Number(o.balance || 0),
      mpesaCode: o.mpesa_transaction_code ? String(o.mpesa_transaction_code) : null,
      dispatchCleared: Boolean(o.dispatch_cleared),
    }));

  const awaitingMpesaCount = activeOrders.filter((o) => {
    const st = String(o.status || '').toLowerCase();
    return st === 'approved' && !o.mpesa_transaction_code && Number(o.balance || 0) > 0;
  }).length;

  // Cold-room inventory & Low-stock Alerts
  const rawStock = stockOnHand();
  const criticalLimit = Math.max(10, Math.floor(threshold * 0.4));
  const allStockItems: DailySummaryStockItem[] = rawStock.map((s) => {
    const inStock = Math.max(0, Number(s.in_stock || 0));
    let severity: 'out' | 'critical' | 'low' | 'ok' = 'ok';
    if (inStock <= 0) severity = 'out';
    else if (inStock <= criticalLimit) severity = 'critical';
    else if (inStock <= threshold) severity = 'low';
    return {
      productId: Number(s.product_id),
      name: String(s.name || 'Farm Eggs'),
      unit: String(s.unit || 'tray'),
      inStock,
      threshold,
      deficit: Math.max(0, threshold - inStock),
      severity,
    };
  });

  const lowStockAlerts = allStockItems.filter((item) => item.inStock <= threshold);
  const totalTraysOnHand = allStockItems.reduce((acc, item) => acc + item.inStock, 0);
  const criticalCount = lowStockAlerts.filter(
    (item) => item.severity === 'out' || item.severity === 'critical'
  ).length;

  const recentMovements = queryAll<Record<string, any>>(
    `SELECT m.id, p.name AS product_name, m.movement, m.quantity, m.moved_on, m.note
     FROM stock_movements m
     JOIN products p ON p.id = m.product_id
     ORDER BY m.id DESC
     LIMIT 8`
  ).map<DailySummaryStockMovementRow>((m) => ({
    id: Number(m.id),
    productName: String(m.product_name || 'Farm Eggs'),
    movement: String(m.movement || 'adjustment'),
    quantity: Number(m.quantity || 0),
    movedOn: String(m.moved_on || '').slice(0, 16),
    note: m.note ? String(m.note) : null,
  }));

  return {
    reportDate,
    generatedAtIso: new Date().toISOString(),
    generatedAtEatLabel: clock.formattedEat,
    lowStockThreshold: threshold,
    sales: {
      todayOrdersCount: todayOrders.length,
      todayTraysSold: todaySums.trays,
      todayEggsRevenue: todaySums.eggs,
      todayTransportRevenue: todaySums.transport,
      todayTotalSales: todaySums.total,
      todayPaymentsCollected: Number(todayPaymentsCollected || 0),
      mtdOrdersCount: mtdOrders.length,
      mtdTraysSold: mtdSums.trays,
      mtdTotalSales: mtdSums.total,
      mtdPaymentsCollected: Number(mtdPaymentsCollected || 0),
      lifetimeOrdersCount: activeOrders.length,
      lifetimeTotalSales: lifetimeSums.total,
      outstandingReceivables,
      topZones,
    },
    pendingOrders: {
      count: pendingRows.length,
      totalTrays: pendingRows.reduce((acc, o) => acc + o.trays, 0),
      totalValue: pendingRows.reduce((acc, o) => acc + o.totalBill, 0),
      awaitingMpesaCount,
      items: pendingRows,
    },
    inventory: {
      totalTraysOnHand,
      alertCount: lowStockAlerts.length,
      criticalCount,
      lowStockAlerts,
      allItems: allStockItems,
      recentMovements,
    },
    settings,
  };
}

export function generateDailySummaryPdf(report: DailySummaryReport): {
  filename: string;
  buffer: Buffer;
  pageCount: number;
} {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Brand Header Band
  doc.setFillColor(20, 90, 50); // #145A32
  doc.rect(0, 0, pageWidth, 32, 'F');
  doc.setFillColor(245, 183, 0); // #F5B700 gold accent stripe
  doc.rect(0, 32, pageWidth, 1.5, 'F');

  doc.setTextColor(253, 230, 138);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('LYMBO VENTURES GENERAL SUPPLIES  |  MOMBASA, KENYA', margin, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('Daily Executive Summary Report', margin, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(209, 250, 229);
  doc.text(
    `Report Date: ${report.reportDate}   |   Generated: ${report.generatedAtEatLabel}`,
    margin,
    27
  );

  // Executive KPI Strip (4 equal cards)
  let y = 40;
  const gap = 3.5;
  const cardW = (contentWidth - gap * 3) / 4;
  const cardH = 21;
  const kpis = [
    {
      label: "TODAY'S SALES",
      value: formatKes(report.sales.todayTotalSales),
      sub: `${report.sales.todayOrdersCount} orders · ${report.sales.todayTraysSold} trays`,
    },
    {
      label: 'MONTH-TO-DATE SALES',
      value: formatKes(report.sales.mtdTotalSales),
      sub: `${report.sales.mtdOrdersCount} orders · ${report.sales.mtdTraysSold} trays`,
    },
    {
      label: 'NEW PENDING ORDERS',
      value: `${report.pendingOrders.count} Orders`,
      sub: `${report.pendingOrders.totalTrays} trays · ${formatKes(report.pendingOrders.totalValue)}`,
    },
    {
      label: 'LOW-STOCK ALERTS',
      value:
        report.inventory.alertCount > 0
          ? `${report.inventory.alertCount} Alert(s)`
          : 'All Nominal',
      sub: `${report.inventory.totalTraysOnHand} trays on hand (Min ${report.lowStockThreshold})`,
      alert: report.inventory.alertCount > 0,
    },
  ];

  kpis.forEach((kpi, idx) => {
    const x = margin + idx * (cardW + gap);
    doc.setFillColor(kpi.alert ? 254 : 248, kpi.alert ? 242 : 250, kpi.alert ? 242 : 252);
    doc.setDrawColor(kpi.alert ? 252 : 226, kpi.alert ? 165 : 232, kpi.alert ? 165 : 240);
    doc.roundedRect(x, y, cardW, cardH, 2, 2, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(kpi.alert ? 185 : 100, kpi.alert ? 28 : 116, kpi.alert ? 28 : 139);
    doc.text(kpi.label, x + 3, y + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(kpi.alert ? 153 : 15, kpi.alert ? 27 : 23, kpi.alert ? 27 : 42);
    doc.text(kpi.value, x + 3, y + 12.2, { maxWidth: cardW - 6 });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(71, 85, 105);
    doc.text(kpi.sub, x + 3, y + 17.5, { maxWidth: cardW - 6 });
  });

  y += cardH + 8;

  // Section 1: Total Sales & Collections Breakdown
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 90, 50);
  doc.text('1. Total Sales & Financial Breakdown', margin, y);
  y += 3;

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [20, 90, 50], textColor: 255, fontSize: 8.5, fontStyle: 'bold' },
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
    },
    head: [['Metric', `Today (${report.reportDate})`, 'Month-to-Date']],
    body: [
      ['Active Orders Count', String(report.sales.todayOrdersCount), String(report.sales.mtdOrdersCount)],
      ['Trays Dispatched / Ordered', `${report.sales.todayTraysSold} trays`, `${report.sales.mtdTraysSold} trays`],
      ['Eggs Subtotal Revenue', formatKes(report.sales.todayEggsRevenue), '—'],
      ['Zone Transport Revenue', formatKes(report.sales.todayTransportRevenue), '—'],
      ['Total Sales Billed (Eggs + Transport)', formatKes(report.sales.todayTotalSales), formatKes(report.sales.mtdTotalSales)],
      ['Payments Collected', formatKes(report.sales.todayPaymentsCollected), formatKes(report.sales.mtdPaymentsCollected)],
      ['Outstanding Receivables (All Active)', formatKes(report.sales.outstandingReceivables), `${report.sales.lifetimeOrdersCount} lifetime orders`],
    ],
  });

  y = ((doc as any).lastAutoTable?.finalY ?? y + 40) + 7;

  // Section 2: New Pending Orders
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 90, 50);
  doc.text(`2. New Pending Orders Requiring Action (${report.pendingOrders.count})`, margin, y);
  y += 3;

  const pendingBody =
    report.pendingOrders.items.length > 0
      ? report.pendingOrders.items.slice(0, 25).map((o) => [
          o.orderNumber,
          o.orderDate,
          o.customerName,
          o.area,
          `${o.trays} trays`,
          formatKes(o.totalBill),
          o.mpesaCode ? `M-Pesa: ${o.mpesaCode}` : o.status.toUpperCase(),
        ])
      : [['—', '—', 'No new pending orders at report generation time.', '—', '0 trays', 'KES 0.00', 'Clear']];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'striped',
    headStyles: { fillColor: [30, 41, 59], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    styles: { fontSize: 8, cellPadding: 2.2, textColor: [30, 41, 59] },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
    head: [['Order #', 'Date', 'Customer', 'Mombasa Zone', 'Qty', 'Total Bill', 'Status / Code']],
    body: pendingBody,
  });

  y = ((doc as any).lastAutoTable?.finalY ?? y + 30) + 7;

  // Section 3: Low-Stock Alerts & Cold-Room Inventory
  if (y > pageHeight - 55) {
    doc.addPage();
    y = 18;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(report.inventory.alertCount > 0 ? 185 : 20, report.inventory.alertCount > 0 ? 28 : 90, report.inventory.alertCount > 0 ? 28 : 50);
  doc.text(
    `3. Low-Stock Alerts & Cold-Room Inventory (Safety Threshold: ${report.lowStockThreshold} Trays)`,
    margin,
    y
  );
  y += 3;

  const stockBody = report.inventory.allItems.map((item) => [
    item.name,
    `${item.inStock} ${item.unit}s`,
    `${item.threshold} ${item.unit}s`,
    item.deficit > 0 ? `-${item.deficit} ${item.unit}s` : '0',
    item.severity === 'out'
      ? 'OUT OF STOCK'
      : item.severity === 'critical'
      ? 'CRITICAL ALERT'
      : item.severity === 'low'
      ? 'LOW STOCK ALERT'
      : 'HEALTHY',
  ]);

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: 'grid',
    headStyles: { fillColor: [180, 83, 9], textColor: 255, fontSize: 8, fontStyle: 'bold' },
    styles: { fontSize: 8.5, cellPadding: 2.4, textColor: [30, 41, 59] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
    },
    head: [['Product / Cold-Room Stock', 'On Hand', 'Safety Min', 'Restock Needed', 'Alert State']],
    body: stockBody,
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 4) {
        const val = String(data.cell.raw || '');
        if (val.includes('OUT') || val.includes('CRITICAL')) {
          data.cell.styles.textColor = [185, 28, 28];
          data.cell.styles.fontStyle = 'bold';
        } else if (val.includes('LOW')) {
          data.cell.styles.textColor = [180, 83, 9];
          data.cell.styles.fontStyle = 'bold';
        } else {
          data.cell.styles.textColor = [20, 90, 50];
        }
      }
    },
  });

  // Footer across all pages
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Lymbo Ventures Automated Admin Report · ${WEBSITE_SENDER_EMAIL} · Mombasa Operations`,
      margin,
      pageHeight - 8
    );
    doc.text(`Page ${p} of ${pageCount}`, pageWidth - margin, pageHeight - 8, { align: 'right' });
  }

  const buffer = Buffer.from(doc.output('arraybuffer'));
  return {
    filename: `lymbo-daily-summary-${report.reportDate}.pdf`,
    buffer,
    pageCount,
  };
}

export function buildDailySummaryHtml(report: DailySummaryReport): string {
  const pendingRowsHtml =
    report.pendingOrders.items.length > 0
      ? report.pendingOrders.items
          .slice(0, 20)
          .map(
            (o) => `
          <tr>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-family:monospace;font-weight:700;">${escapeHtml(o.orderNumber)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(o.customerName)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(o.area)}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${o.trays}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${escapeHtml(formatKes(o.totalBill))}</td>
            <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">${escapeHtml(o.mpesaCode ? `Code: ${o.mpesaCode}` : o.status.toUpperCase())}</td>
          </tr>`
          )
          .join('')
      : `<tr><td colspan="6" style="padding:14px;text-align:center;color:#64748b;">No new pending orders awaiting review.</td></tr>`;

  const stockRowsHtml = report.inventory.allItems
    .map((item) => {
      const statusColor =
        item.severity === 'out' || item.severity === 'critical'
          ? '#b91c1c'
          : item.severity === 'low'
          ? '#b45309'
          : '#145a32';
      const statusLabel =
        item.severity === 'out'
          ? 'OUT OF STOCK'
          : item.severity === 'critical'
          ? 'CRITICAL LOW STOCK'
          : item.severity === 'low'
          ? 'LOW STOCK ALERT'
          : 'Healthy';
      return `
        <tr>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:600;">${escapeHtml(item.name)}</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${item.inStock} ${escapeHtml(item.unit)}s</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">${item.threshold} ${escapeHtml(item.unit)}s</td>
          <td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;font-weight:700;color:${statusColor};">${statusLabel}</td>
        </tr>`;
    })
    .join('');

  return [
    '<!doctype html>',
    '<html><head><meta charset="utf-8">',
    '<style>@page{size:A4;margin:16mm;}@media print{body{background:#ffffff!important;padding:0!important;}.report-shell{box-shadow:none!important;border:none!important;}}</style>',
    '</head><body style="font-family:Arial,Helvetica,sans-serif;background:#f8fafc;color:#0f172a;padding:24px;margin:0;">',
    '<div class="report-shell" style="max-width:720px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">',
    '  <div style="background:#145A32;color:#ffffff;padding:22px 24px;border-bottom:4px solid #F5B700;">',
    '    <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:#fde68a;font-weight:700;">Lymbo Ventures General Supplies · Mombasa</div>',
    '    <h1 style="margin:6px 0 4px;font-size:21px;">Daily Executive Summary Report</h1>',
    `    <div style="font-size:12px;color:#d1fae5;">Report Date: ${escapeHtml(report.reportDate)} · Generated: ${escapeHtml(report.generatedAtEatLabel)} · PDF Attached</div>`,
    '  </div>',
    '  <div style="padding:24px;font-size:13px;line-height:1.55;">',
    '    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;margin-bottom:20px;"><tr>',
    `      <td width="33%" style="padding:12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:8px;vertical-align:top;"><div style="font-size:11px;color:#145A32;font-weight:700;">TODAY'S SALES</div><div style="font-size:18px;font-weight:700;margin:4px 0;">${escapeHtml(formatKes(report.sales.todayTotalSales))}</div><div style="font-size:11px;color:#475569;">${report.sales.todayOrdersCount} orders · ${report.sales.todayTraysSold} trays · MTD ${escapeHtml(formatKes(report.sales.mtdTotalSales))}</div></td>`,
    '      <td width="12"></td>',
    `      <td width="33%" style="padding:12px;background:#fffbeb;border:1px solid #fde68a;border-radius:8px;vertical-align:top;"><div style="font-size:11px;color:#92400e;font-weight:700;">NEW PENDING ORDERS</div><div style="font-size:18px;font-weight:700;margin:4px 0;">${report.pendingOrders.count} Orders</div><div style="font-size:11px;color:#78350f;">${report.pendingOrders.totalTrays} trays · ${escapeHtml(formatKes(report.pendingOrders.totalValue))}</div></td>`,
    '      <td width="12"></td>',
    `      <td width="33%" style="padding:12px;background:${report.inventory.alertCount > 0 ? '#fef2f2' : '#f8fafc'};border:1px solid ${report.inventory.alertCount > 0 ? '#fecaca' : '#e2e8f0'};border-radius:8px;vertical-align:top;"><div style="font-size:11px;color:${report.inventory.alertCount > 0 ? '#b91c1c' : '#334155'};font-weight:700;">LOW-STOCK ALERTS</div><div style="font-size:18px;font-weight:700;margin:4px 0;">${report.inventory.alertCount} Alert(s)</div><div style="font-size:11px;color:#475569;">${report.inventory.totalTraysOnHand} trays on hand (Min ${report.lowStockThreshold})</div></td>`,
    '    </tr></table>',
    '    <h2 style="font-size:15px;color:#145A32;margin:18px 0 8px;">1. Sales &amp; Collections Overview</h2>',
    '    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;margin-bottom:20px;">',
    `      <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Today's Total Sales (Eggs + Transport)</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${escapeHtml(formatKes(report.sales.todayTotalSales))}</td></tr>`,
    `      <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Today's Payments Collected</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${escapeHtml(formatKes(report.sales.todayPaymentsCollected))}</td></tr>`,
    `      <tr><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Month-to-Date Total Sales (${report.sales.mtdOrdersCount} orders · ${report.sales.mtdTraysSold} trays)</td><td style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">${escapeHtml(formatKes(report.sales.mtdTotalSales))}</td></tr>`,
    `      <tr><td style="padding:8px 10px;">Outstanding Active Receivables</td><td style="padding:8px 10px;text-align:right;font-weight:700;">${escapeHtml(formatKes(report.sales.outstandingReceivables))}</td></tr>`,
    '    </table>',
    `    <h2 style="font-size:15px;color:#145A32;margin:18px 0 8px;">2. New Pending Orders (${report.pendingOrders.count})</h2>`,
    '    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;margin-bottom:20px;">',
    '      <thead><tr style="background:#f8fafc;color:#475569;text-align:left;"><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Order #</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Customer</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Zone</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">Trays</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">Total</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Status</th></tr></thead>',
    `      <tbody>${pendingRowsHtml}</tbody>`,
    '    </table>',
    `    <h2 style="font-size:15px;color:#145A32;margin:18px 0 8px;">3. Low-Stock Alerts &amp; Cold-Room Stock (Threshold: ${report.lowStockThreshold} Trays)</h2>`,
    '    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px;border:1px solid #e2e8f0;">',
    '      <thead><tr style="background:#f8fafc;color:#475569;text-align:left;"><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Product</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">On Hand</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;text-align:right;">Safety Min</th><th style="padding:8px 10px;border-bottom:1px solid #e2e8f0;">Status</th></tr></thead>',
    `      <tbody>${stockRowsHtml}</tbody>`,
    '    </table>',
    `    <p style="margin-top:18px;font-size:11px;color:#64748b;">A print-ready A4 PDF copy (<strong>lymbo-daily-summary-${escapeHtml(report.reportDate)}.pdf</strong>) is attached to this message. Automated dispatch from ${escapeHtml(WEBSITE_SENDER_EMAIL)}.</p>`,
    '  </div>',
    '</div>',
    '</body></html>',
  ].join('\n');
}

export function buildDailySummaryText(report: DailySummaryReport): string {
  const lines: string[] = [
    `LYMBO VENTURES — DAILY EXECUTIVE SUMMARY REPORT (${report.reportDate})`,
    `Generated: ${report.generatedAtEatLabel}`,
    '',
    '1. TOTAL SALES & COLLECTIONS',
    `- Today's Sales: ${formatKes(report.sales.todayTotalSales)} (${report.sales.todayOrdersCount} orders, ${report.sales.todayTraysSold} trays)`,
    `- Today's Payments Collected: ${formatKes(report.sales.todayPaymentsCollected)}`,
    `- Month-to-Date Sales: ${formatKes(report.sales.mtdTotalSales)} (${report.sales.mtdOrdersCount} orders, ${report.sales.mtdTraysSold} trays)`,
    `- Outstanding Receivables: ${formatKes(report.sales.outstandingReceivables)}`,
    '',
    `2. NEW PENDING ORDERS (${report.pendingOrders.count} | ${formatKes(report.pendingOrders.totalValue)})`,
  ];

  if (report.pendingOrders.items.length === 0) {
    lines.push('- None');
  } else {
    for (const o of report.pendingOrders.items.slice(0, 20)) {
      lines.push(
        `- ${o.orderNumber} | ${o.customerName} (${o.area}) | ${o.trays} trays | ${formatKes(o.totalBill)} | ${o.mpesaCode ? `M-Pesa ${o.mpesaCode}` : o.status}`
      );
    }
  }

  lines.push('');
  lines.push(`3. LOW-STOCK ALERTS & INVENTORY (Threshold: ${report.lowStockThreshold} Trays)`);
  for (const s of report.inventory.allItems) {
    const tag =
      s.severity === 'ok' ? 'OK' : s.severity === 'low' ? 'LOW STOCK ALERT' : s.severity.toUpperCase();
    lines.push(`- ${s.name}: ${s.inStock} ${s.unit}s on hand (Min ${s.threshold}) [${tag}]`);
  }

  lines.push('');
  lines.push(`Attached PDF: lymbo-daily-summary-${report.reportDate}.pdf`);
  return lines.join('\n');
}

let isDispatchingDailySummary = false;

export async function sendDailySummaryEmails(params: {
  actor?: Partial<ActorContext> | null;
  trigger: 'manual' | 'scheduled';
  recipientsOverride?: string[];
  reportDate?: string;
}): Promise<DailySummarySendOutcome> {
  const report = compileDailySummaryReport({ reportDate: params.reportDate });
  const settings = report.settings;

  const rawRecipients =
    params.recipientsOverride && params.recipientsOverride.length > 0
      ? params.recipientsOverride
      : settings.recipientEmails;
  const recipients = Array.from(
    new Set(rawRecipients.map((r) => String(r || '').trim().toLowerCase()).filter(isValidDeliveryEmail))
  );

  const pdf = generateDailySummaryPdf(report);
  const subject = `Lymbo Ventures Daily Summary (${report.reportDate}) — Sales ${formatKes(report.sales.todayTotalSales)} · ${report.pendingOrders.count} Pending · ${report.inventory.alertCount} Stock Alert(s)`;
  const textBody = buildDailySummaryText(report);
  const htmlBody = buildDailySummaryHtml(report);
  const fromEmail = resolveConfiguredFromEmail();

  if (recipients.length === 0) {
    const msg = 'No valid admin recipient email addresses configured for Daily Summary dispatch.';
    recordDailySummaryRun({ dateEat: report.reportDate, ok: false, errorMessage: msg });
    return {
      ok: false,
      trigger: params.trigger,
      reportDate: report.reportDate,
      pdfFilename: pdf.filename,
      pdfBytes: pdf.buffer.length,
      recipientsAttempted: [],
      recipientsSucceeded: [],
      recipientsFailed: [{ email: 'none', error: msg }],
      errorMessage: msg,
      report,
    };
  }

  const succeeded: string[] = [];
  const failed: Array<{ email: string; error: string }> = [];
  const stampSql = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const stampIso = new Date().toISOString();

  const attachments = settings.includePdfAttachment
    ? [{ filename: pdf.filename, content: pdf.buffer, contentType: 'application/pdf' }]
    : undefined;

  for (const recipient of recipients) {
    const outboxId = sendOutboxEmail(recipient, subject, 'daily_admin_summary', textBody, {
      metadata: {
        reportDate: report.reportDate,
        trigger: params.trigger,
        todaySales: report.sales.todayTotalSales,
        mtdSales: report.sales.mtdTotalSales,
        pendingOrdersCount: report.pendingOrders.count,
        lowStockAlertCount: report.inventory.alertCount,
        pdfFilename: pdf.filename,
        pdfBytes: pdf.buffer.length,
      },
    });

    const outcome = await dispatchEmailMessage({
      toEmail: recipient,
      fromEmail,
      subject,
      textBody,
      htmlBody,
      attachments,
    });

    if (outcome.ok) {
      succeeded.push(recipient);
      recordEmailLog({
        orderId: null,
        recipientEmail: recipient,
        status: 'Success',
        errorMessage: null,
        sentAt: stampIso,
        emailType: 'daily_admin_summary',
      });
      recordEmailAuditLog({
        orderId: null,
        orderNumber: `DAILY-${report.reportDate}`,
        outboxEmailId: outboxId,
        emailType: 'daily_admin_summary',
        recipientEmail: recipient,
        subject,
        status: 'sent',
        amountKes: report.sales.todayTotalSales,
        actorName: params.actor?.name || (params.trigger === 'scheduled' ? 'Daily Scheduler' : 'Admin'),
        actorRole: params.actor?.role || 'system',
        reason: `Daily summary PDF report dispatched (${params.trigger}) via ${outcome.provider}`,
        attemptedAt: stampSql,
        sentAt: stampSql,
      });
    } else {
      const errMsg = outcome.errorMessage || 'Failed to send daily summary email';
      failed.push({ email: recipient, error: errMsg });
      recordEmailLog({
        orderId: null,
        recipientEmail: recipient,
        status: 'Failed',
        errorMessage: errMsg,
        sentAt: stampIso,
        emailType: 'daily_admin_summary',
      });
      recordEmailAuditLog({
        orderId: null,
        orderNumber: `DAILY-${report.reportDate}`,
        outboxEmailId: outboxId,
        emailType: 'daily_admin_summary',
        recipientEmail: recipient,
        subject,
        status: 'failed',
        amountKes: report.sales.todayTotalSales,
        actorName: params.actor?.name || (params.trigger === 'scheduled' ? 'Daily Scheduler' : 'Admin'),
        actorRole: params.actor?.role || 'system',
        reason: errMsg,
        attemptedAt: stampSql,
        failedAt: stampSql,
      });
    }
  }

  const overallOk = succeeded.length > 0 && failed.length === 0;
  const combinedError = failed.length > 0 ? failed.map((f) => `${f.email}: ${f.error}`).join(' | ') : null;

  const updatedSettings = recordDailySummaryRun({
    dateEat: report.reportDate,
    ok: succeeded.length > 0,
    errorMessage: combinedError,
  });

  audit(
    succeeded.length > 0 ? 'DAILY_SUMMARY_EMAIL_SENT' : 'DAILY_SUMMARY_EMAIL_FAILED',
    report.reportDate,
    pdf.filename,
    'reports',
    {
      trigger: params.trigger,
      recipientsSucceeded: succeeded,
      recipientsFailed: failed,
      todaySales: report.sales.todayTotalSales,
      pendingOrdersCount: report.pendingOrders.count,
      lowStockAlerts: report.inventory.alertCount,
    },
    params.actor || { id: null, name: 'Daily Summary Scheduler', role: 'system' }
  );

  return {
    ok: overallOk || succeeded.length > 0,
    trigger: params.trigger,
    reportDate: report.reportDate,
    pdfFilename: pdf.filename,
    pdfBytes: pdf.buffer.length,
    recipientsAttempted: recipients,
    recipientsSucceeded: succeeded,
    recipientsFailed: failed,
    errorMessage: combinedError,
    report: {
      ...report,
      settings: updatedSettings,
    },
  };
}

let schedulerTimer: NodeJS.Timeout | null = null;

export async function tickDailySummaryScheduler(): Promise<void> {
  if (isDispatchingDailySummary) return;
  try {
    const settings = getDailySummarySettings();
    if (!settings.enabled) return;

    const clock = getEatClock();
    if (settings.lastSentDate === clock.dateEat) return;

    const currentMinutes = clock.hourEat * 60 + clock.minuteEat;
    const scheduledMinutes = settings.sendHourEat * 60 + settings.sendMinuteEat;
    if (currentMinutes < scheduledMinutes) return;

    isDispatchingDailySummary = true;
    await sendDailySummaryEmails({
      trigger: 'scheduled',
      actor: { id: null, name: 'Daily Summary Scheduler', role: 'system' },
    });
  } catch (err) {
    console.error('[DailySummaryScheduler] Error during scheduled summary check:', err);
  } finally {
    isDispatchingDailySummary = false;
  }
}

export function startDailySummaryScheduler(): void {
  if (schedulerTimer) return;
  // Check 15 seconds after boot (in case server was restarted past daily send time), then every 60s
  const bootCheck = setTimeout(() => {
    void tickDailySummaryScheduler();
  }, 15_000);
  bootCheck.unref();

  schedulerTimer = setInterval(() => {
    void tickDailySummaryScheduler();
  }, 60_000);
  schedulerTimer.unref();
}
