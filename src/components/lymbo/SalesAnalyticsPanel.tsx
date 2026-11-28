import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, MapPin, RefreshCw, RotateCcw, TrendingUp } from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';

type TimeframeOption = '6m' | '12m' | 'all';
type SegmentOption = 'all' | 'retail' | 'institution';
type StatusScopeOption = 'active' | 'confirmed';
type MonthlyViewMode = 'revenue' | 'volume' | 'segments';
type ZoneMetricMode = 'ordersCount' | 'traysSold' | 'totalRevenue';

interface MonthlyTrendPoint {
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
}

interface MombasaZoneStat {
  area: string;
  deliveryFee: number;
  etaHours: string;
  ordersCount: number;
  traysSold: number;
  eggsRevenue: number;
  transportRevenue: number;
  totalRevenue: number;
  retailOrders: number;
  institutionOrders: number;
  orderSharePct: number;
  traySharePct: number;
  revenueSharePct: number;
}

interface AnalyticsSummary {
  totalOrders: number;
  totalTrays: number;
  totalEggs: number;
  eggsRevenue: number;
  transportRevenue: number;
  totalRevenue: number;
  paymentsCollected: number;
  avgOrderValue: number;
  activeZonesCount: number;
  coverageZonesCount: number;
  topZone: {
    area: string;
    ordersCount: number;
    traysSold: number;
    totalRevenue: number;
    orderSharePct: number;
  } | null;
  topMonth: {
    monthKey: string;
    monthLabel: string;
    totalRevenue: number;
    traysSold: number;
    ordersCount: number;
  } | null;
  lifetimeTotalOrders: number;
  lifetimeTotalTrays: number;
  lifetimeTotalRevenue: number;
  lifetimePaymentsCollected: number;
}

interface AnalyticsResponse {
  filters: {
    timeframe: TimeframeOption;
    segment: SegmentOption;
    statusScope: StatusScopeOption;
  };
  summary: AnalyticsSummary;
  monthlyTrends: MonthlyTrendPoint[];
  deliveryZones: MombasaZoneStat[];
}

const ZONE_PALETTE = [
  '#145A32',
  '#1E7A45',
  '#F5B700',
  '#0F766E',
  '#D97706',
  '#2563EB',
  '#475569',
  '#15803D',
  '#B45309',
  '#0369A1',
];

function formatCompactKes(val: number): string {
  const num = Number(val || 0);
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (Math.abs(num) >= 1_000) return `${(num / 1_000).toFixed(0)}k`;
  return String(num);
}

function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const msg = (err as { message?: unknown }).message;
    if (typeof msg === 'string' && msg) return msg;
  }
  return fallback;
}

const ChartViewport: React.FC<{
  heightClass?: string;
  children: React.ReactNode;
}> = ({ heightClass = 'h-72', children }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;

    const update = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setReady(true);
      }
    };
    update();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver((entries) => {
        for (const entry of entries) {
          if (entry.contentRect.width > 0 && entry.contentRect.height > 0) {
            setReady(true);
          }
        }
      });
      ro.observe(el);
    }

    window.addEventListener('resize', update);
    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div ref={hostRef} className={`w-full ${heightClass} min-w-0`}>
      {ready ? (
        <ResponsiveContainer width="100%" height="100%">
          {children as React.ReactElement}
        </ResponsiveContainer>
      ) : (
        <div className="w-full h-full bg-slate-50 rounded-lg animate-pulse" />
      )}
    </div>
  );
};

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
  dataKey?: string;
  payload?: Record<string, unknown>;
}

const MonthlyTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  label?: string;
}> = ({ active, payload, label }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as unknown as MonthlyTrendPoint | undefined;
  if (!row) return null;

  return (
    <div className="bg-slate-900 text-white rounded-lg px-3.5 py-3 shadow-lg border border-slate-700 text-xs space-y-1.5 min-w-[220px]">
      <div className="font-semibold text-white border-b border-slate-700 pb-1.5 flex items-center justify-between gap-4">
        <span>{row.monthLabel || label}</span>
        <span className="font-mono tabular-nums text-slate-300">{row.ordersCount} orders</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Eggs Revenue:</span>
        <span className="font-mono tabular-nums font-semibold text-emerald-300">
          KES {row.eggsRevenue.toLocaleString()}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Transport Fees:</span>
        <span className="font-mono tabular-nums font-semibold text-amber-300">
          KES {row.transportRevenue.toLocaleString()}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800">
        <span className="text-white font-semibold">Total Billed:</span>
        <span className="font-mono tabular-nums font-bold text-white">
          KES {row.totalRevenue.toLocaleString()}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400 pt-0.5">
        <span>Trays Sold: {row.traysSold.toLocaleString()}</span>
        <span>({row.eggsSold.toLocaleString()} eggs)</span>
      </div>
    </div>
  );
};

const ZoneTooltip: React.FC<{
  active?: boolean;
  payload?: TooltipPayloadEntry[];
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload as unknown as MombasaZoneStat | undefined;
  if (!row) return null;

  return (
    <div className="bg-slate-900 text-white rounded-lg px-3.5 py-3 shadow-lg border border-slate-700 text-xs space-y-1.5 min-w-[220px]">
      <div className="font-semibold text-white border-b border-slate-700 pb-1.5 flex items-center justify-between gap-4">
        <span>{row.area}</span>
        <span className="font-mono tabular-nums text-amber-300">Fee KES {row.deliveryFee}</span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Orders Placed:</span>
        <span className="font-mono tabular-nums font-semibold">
          {row.ordersCount} ({row.orderSharePct}%)
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Trays Delivered:</span>
        <span className="font-mono tabular-nums font-semibold text-emerald-300">
          {row.traysSold.toLocaleString()} ({row.traySharePct}%)
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-800">
        <span className="text-white font-semibold">Zone Total:</span>
        <span className="font-mono tabular-nums font-bold">
          KES {row.totalRevenue.toLocaleString()}
        </span>
      </div>
      <div className="text-[11px] text-slate-400">
        Retail {row.retailOrders} · Institutional {row.institutionOrders} · ETA {row.etaHours}
      </div>
    </div>
  );
};

export const SalesAnalyticsPanel: React.FC = () => {
  const [timeframe, setTimeframe] = useState<TimeframeOption>('6m');
  const [segment, setSegment] = useState<SegmentOption>('all');
  const [statusScope, setStatusScope] = useState<StatusScopeOption>('active');
  const [monthlyMode, setMonthlyMode] = useState<MonthlyViewMode>('revenue');
  const [zoneMetric, setZoneMetric] = useState<ZoneMetricMode>('ordersCount');
  const [showZeroZones, setShowZeroZones] = useState<boolean>(false);

  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        timeframe,
        segment,
        statusScope,
      });
      const res = await apiFetch<AnalyticsResponse>(`/api/reports/analytics?${qs.toString()}`);
      setData(res);
    } catch (err: unknown) {
      setError(extractErrorMessage(err, 'Failed to load sales and Mombasa zone analytics'));
    } finally {
      setLoading(false);
    }
  }, [timeframe, segment, statusScope]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  // Listen for order updates dispatched by OrdersTabPanel so charts stay synced
  useEffect(() => {
    const handleOrdersUpdated = () => {
      void loadAnalytics();
    };
    window.addEventListener('lymbo:orders-updated', handleOrdersUpdated);
    return () => {
      window.removeEventListener('lymbo:orders-updated', handleOrdersUpdated);
    };
  }, [loadAnalytics]);

  const activeZones = useMemo(
    () => (data?.deliveryZones || []).filter((z) => z.ordersCount > 0),
    [data]
  );

  const chartZones = useMemo(() => {
    if (!data) return [];
    const base = showZeroZones ? data.deliveryZones : activeZones;
    return [...base].sort((a, b) => {
      const diff = Number(b[zoneMetric] || 0) - Number(a[zoneMetric] || 0);
      if (diff !== 0) return diff;
      return b.traysSold - a.traysSold;
    });
  }, [data, activeZones, showZeroZones, zoneMetric]);

  const handleResetFilters = () => {
    setTimeframe('6m');
    setSegment('all');
    setStatusScope('active');
  };

  const handleExportCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    lines.push('MONTHLY EGG SALES TRENDS');
    lines.push('Month Key,Month Label,Orders,Trays Sold,Eggs Sold,Eggs Revenue (KES),Transport Fees (KES),Total Billed (KES),Retail Trays,Institutional Trays');
    for (const m of data.monthlyTrends) {
      lines.push(
        [
          m.monthKey,
          `"${m.monthLabel}"`,
          m.ordersCount,
          m.traysSold,
          m.eggsSold,
          m.eggsRevenue,
          m.transportRevenue,
          m.totalRevenue,
          m.retailTrays,
          m.institutionTrays,
        ].join(',')
      );
    }
    lines.push('');
    lines.push('MOMBASA DELIVERY ZONES');
    lines.push('Zone,Standard Delivery Fee (KES),ETA,Orders,Order Share %,Trays Sold,Eggs Revenue (KES),Transport Fees (KES),Total Revenue (KES)');
    for (const z of data.deliveryZones) {
      lines.push(
        [
          `"${z.area}"`,
          z.deliveryFee,
          `"${z.etaHours}"`,
          z.ordersCount,
          `${z.orderSharePct}%`,
          z.traysSold,
          z.eggsRevenue,
          z.transportRevenue,
          z.totalRevenue,
        ].join(',')
      );
    }

    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `lymbo-sales-zones-${timeframe}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const summary = data?.summary;
  const hasOrdersInWindow = Boolean(summary && summary.totalOrders > 0);
  const zoneMetricLabel =
    zoneMetric === 'ordersCount'
      ? 'Orders Placed'
      : zoneMetric === 'traysSold'
      ? 'Egg Trays'
      : 'Total Sales (KES)';

  return (
    <div data-testid="sales-analytics-panel" className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl font-bold text-slate-900">
            Monthly Egg Sales &amp; Mombasa Delivery Zones
          </h2>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Live SQLite Orders &amp; Dispatch Ledger</span>
            <span aria-hidden="true">·</span>
            <span>Mombasa County Coverage ({summary?.coverageZonesCount ?? 10} zones)</span>
            <span aria-hidden="true">·</span>
            <span>Currency: KES (Eggs + Transport)</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="analytics-export-csv"
            disabled={!data}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 rounded-lg text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download CSV</span>
          </button>
          <button
            type="button"
            data-testid="analytics-refresh-button"
            onClick={() => void loadAnalytics()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 rounded-lg text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Interactive Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: '6m', label: '6 Months' },
                { id: '12m', label: '12 Months' },
                { id: 'all', label: 'All History' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`analytics-timeframe-${opt.id}`}
                onClick={() => setTimeframe(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  timeframe === opt.id
                    ? 'bg-white text-[#145A32] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Buyers' },
                { id: 'retail', label: 'Retail' },
                { id: 'institution', label: 'Institutions (LPO)' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`analytics-segment-${opt.id}`}
                onClick={() => setSegment(opt.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  segment === opt.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <label htmlFor="analytics-status-scope" className="text-xs font-medium text-slate-600">
            Order Scope
          </label>
          <select
            id="analytics-status-scope"
            data-testid="analytics-status-scope"
            value={statusScope}
            onChange={(e) => setStatusScope(e.target.value === 'confirmed' ? 'confirmed' : 'active')}
            className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800"
          >
            <option value="active">All Non-Cancelled Orders</option>
            <option value="confirmed">Approved, Confirmed &amp; Delivered</option>
          </select>
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div
          data-testid="analytics-error-banner"
          className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-900"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void loadAnalytics()}
            className="px-3 py-1.5 bg-white border border-rose-300 hover:bg-rose-100 rounded-lg font-semibold whitespace-nowrap"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && !data && (
        <div data-testid="analytics-loading-skeleton" className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="bg-white border border-slate-200 rounded-xl p-4 h-24 animate-pulse">
                <div className="h-3 w-24 bg-slate-200 rounded mb-3" />
                <div className="h-6 w-32 bg-slate-200 rounded" />
              </div>
            ))}
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-5 h-96 animate-pulse" />
          <div className="bg-white border border-slate-200 rounded-xl p-5 h-96 animate-pulse" />
        </div>
      )}

      {/* Populated & Empty States */}
      {data && (
        <>
          {/* 4-Card KPI Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Total Egg Sales (Window)</div>
              <div
                data-testid="kpi-total-revenue"
                className="font-mono text-xl font-bold text-slate-900 mt-1 tabular-nums"
              >
                KES {Number(summary?.totalRevenue || 0).toLocaleString()}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                Eggs KES {Number(summary?.eggsRevenue || 0).toLocaleString()} · Transport KES{' '}
                {Number(summary?.transportRevenue || 0).toLocaleString()}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Trays Distributed</div>
              <div
                data-testid="kpi-total-trays"
                className="font-mono text-xl font-bold text-[#145A32] mt-1 tabular-nums"
              >
                {Number(summary?.totalTrays || 0).toLocaleString()} trays
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {Number(summary?.totalEggs || 0).toLocaleString()} individual eggs · {summary?.totalOrders || 0} orders
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Top Mombasa Zone</div>
              <div
                data-testid="kpi-top-zone"
                className="font-display text-xl font-bold text-slate-900 mt-1 truncate"
              >
                {summary?.topZone ? summary.topZone.area : 'No orders yet'}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {summary?.topZone
                  ? `${summary.topZone.ordersCount} orders (${summary.topZone.orderSharePct}%) · ${summary.topZone.traysSold} trays`
                  : `${summary?.activeZonesCount || 0} of ${summary?.coverageZonesCount || 10} zones active`}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <div className="text-xs font-medium text-slate-500">Peak Sales Month</div>
              <div
                data-testid="kpi-top-month"
                className="font-display text-xl font-bold text-slate-900 mt-1 truncate"
              >
                {summary?.topMonth ? summary.topMonth.monthLabel : 'No sales recorded'}
              </div>
              <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
                {summary?.topMonth
                  ? `KES ${summary.topMonth.totalRevenue.toLocaleString()} · ${summary.topMonth.traysSold} trays`
                  : `Avg order KES ${Number(summary?.avgOrderValue || 0).toLocaleString()}`}
              </div>
            </div>
          </div>

          {/* Empty Filter State */}
          {!hasOrdersInWindow && (
            <div
              data-testid="analytics-empty-state"
              className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3"
            >
              <div className="font-display text-base font-bold text-slate-900">
                No orders match the active filter combination
              </div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Monthly sales trends and Mombasa delivery zone charts populate automatically from customer orders. Try broadening the buyer segment, timeframe, or order status scope.
              </p>
              <div>
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Filters</span>
                </button>
              </div>
            </div>
          )}

          {/* Chart 1: Monthly Egg Sales Trends */}
          <section
            data-testid="monthly-sales-chart-card"
            className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#145A32]" />
                  <span>Monthly Egg Sales Trends</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Eggs revenue, transport fees, tray demand, and retail vs. institutional volume by month
                </p>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'revenue', label: 'Revenue (KES)' },
                    { id: 'volume', label: 'Trays & Orders' },
                    { id: 'segments', label: 'Buyer Split' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    data-testid={`monthly-mode-${mode.id}`}
                    onClick={() => setMonthlyMode(mode.id)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                      monthlyMode === mode.id
                        ? 'bg-white text-[#145A32] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            <ChartViewport heightClass="h-80">
              {monthlyMode === 'revenue' ? (
                <ComposedChart data={data.monthlyTrends} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fill: '#475569', fontSize: 11 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `KES ${formatCompactKes(Number(v))}`}
                    tick={{ fill: '#475569', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={72}
                  />
                  <Tooltip content={<MonthlyTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="eggsRevenue"
                    name="Cost of Eggs (KES)"
                    stackId="rev"
                    fill="#145A32"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={44}
                  />
                  <Bar
                    dataKey="transportRevenue"
                    name="Transport Fees (KES)"
                    stackId="rev"
                    fill="#F5B700"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                  />
                  <Line
                    type="monotone"
                    dataKey="totalRevenue"
                    name="Total Sales (KES)"
                    stroke="#0F172A"
                    strokeWidth={2}
                    dot={{ r: 3.5, fill: '#0F172A' }}
                    activeDot={{ r: 5 }}
                  />
                </ComposedChart>
              ) : monthlyMode === 'volume' ? (
                <ComposedChart data={data.monthlyTrends} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                  <defs>
                    <linearGradient id="lymboTraysFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#145A32" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#145A32" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fill: '#475569', fontSize: 11 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    yAxisId="trays"
                    tick={{ fill: '#145A32', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <YAxis
                    yAxisId="orders"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fill: '#D97706', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={42}
                  />
                  <Tooltip content={<MonthlyTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Area
                    yAxisId="trays"
                    type="monotone"
                    dataKey="traysSold"
                    name="Trays Sold (30 eggs/tray)"
                    stroke="#145A32"
                    strokeWidth={2.5}
                    fill="url(#lymboTraysFill)"
                  />
                  <Line
                    yAxisId="orders"
                    type="monotone"
                    dataKey="ordersCount"
                    name="Order Count"
                    stroke="#D97706"
                    strokeWidth={2.2}
                    dot={{ r: 4, fill: '#D97706' }}
                  />
                </ComposedChart>
              ) : (
                <BarChart data={data.monthlyTrends} margin={{ top: 10, right: 16, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                  <XAxis
                    dataKey="monthLabel"
                    tick={{ fill: '#475569', fontSize: 11 }}
                    axisLine={{ stroke: '#CBD5E1' }}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fill: '#475569', fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip content={<MonthlyTooltip />} />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  <Bar
                    dataKey="institutionTrays"
                    name="Institutional / LPO Trays"
                    fill="#145A32"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                  <Bar
                    dataKey="retailTrays"
                    name="Household / Retail Trays"
                    fill="#F5B700"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              )}
            </ChartViewport>
          </section>

          {/* Chart 2: Common Delivery Zones in Mombasa */}
          <div className="grid lg:grid-cols-12 gap-5 items-stretch">
            <section
              data-testid="mombasa-zones-bar-card"
              className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                    <MapPin className="w-4 h-4 text-[#145A32]" />
                    <span>Common Delivery Zones in Mombasa</span>
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ranked by {zoneMetricLabel.toLowerCase()} across coastal dispatch routes
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'ordersCount', label: 'Orders' },
                        { id: 'traysSold', label: 'Trays' },
                        { id: 'totalRevenue', label: 'Sales (KES)' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        data-testid={`zone-metric-${m.id}`}
                        onClick={() => setZoneMetric(m.id)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                          zoneMetric === m.id
                            ? 'bg-white text-[#145A32] shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {chartZones.length > 0 ? (
                <ChartViewport heightClass={showZeroZones ? 'h-96' : 'h-72'}>
                  <BarChart
                    data={chartZones}
                    layout="vertical"
                    margin={{ top: 6, right: 24, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" horizontal={false} />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tickFormatter={(v) =>
                        zoneMetric === 'totalRevenue' ? formatCompactKes(Number(v)) : String(v)
                      }
                      tick={{ fill: '#475569', fontSize: 11 }}
                      axisLine={{ stroke: '#CBD5E1' }}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="area"
                      width={112}
                      tick={{ fill: '#0F172A', fontSize: 11, fontWeight: 500 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ZoneTooltip />} />
                    <Bar
                      dataKey={zoneMetric}
                      name={zoneMetricLabel}
                      radius={[0, 4, 4, 0]}
                      maxBarSize={26}
                    >
                      {chartZones.map((entry, idx) => (
                        <Cell
                          key={entry.area}
                          fill={ZONE_PALETTE[idx % ZONE_PALETTE.length]}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ChartViewport>
              ) : (
                <div className="h-72 flex flex-col items-center justify-center text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg p-6">
                  <p>No active Mombasa delivery zones found for the current filter.</p>
                  <button
                    type="button"
                    onClick={() => setShowZeroZones(true)}
                    className="mt-2 text-[#145A32] font-semibold hover:underline"
                  >
                    Show all 10 Mombasa delivery zones
                  </button>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs text-slate-500">
                <span>
                  Showing {chartZones.length} of {data.deliveryZones.length} Mombasa delivery zones
                </span>
                <button
                  type="button"
                  data-testid="toggle-zero-zones"
                  onClick={() => setShowZeroZones((prev) => !prev)}
                  className="font-semibold text-[#145A32] hover:underline whitespace-nowrap"
                >
                  {showZeroZones ? 'Active zones only' : 'Include untapped Mombasa zones'}
                </button>
              </div>
            </section>

            {/* Zone Share Donut + Ranked Summary */}
            <section
              data-testid="mombasa-zones-share-card"
              className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  Mombasa Zone Share
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Proportion of {zoneMetric === 'traysSold' ? 'egg trays' : zoneMetric === 'totalRevenue' ? 'sales value' : 'customer orders'} per zone
                </p>
              </div>

              {activeZones.length > 0 ? (
                <>
                  <ChartViewport heightClass="h-56">
                    <PieChart>
                      <Pie
                        data={activeZones}
                        dataKey={zoneMetric}
                        nameKey="area"
                        cx="50%"
                        cy="50%"
                        innerRadius={52}
                        outerRadius={82}
                        paddingAngle={2}
                      >
                        {activeZones.map((entry, idx) => (
                          <Cell
                            key={entry.area}
                            fill={ZONE_PALETTE[idx % ZONE_PALETTE.length]}
                          />
                        ))}
                      </Pie>
                      <Tooltip content={<ZoneTooltip />} />
                    </PieChart>
                  </ChartViewport>

                  <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                    {activeZones.slice(0, 6).map((z, idx) => {
                      const shareVal =
                        zoneMetric === 'traysSold'
                          ? z.traySharePct
                          : zoneMetric === 'totalRevenue'
                          ? z.revenueSharePct
                          : z.orderSharePct;
                      return (
                        <div
                          key={z.area}
                          className="py-2 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-2.5 h-2.5 rounded-sm shrink-0"
                              style={{ backgroundColor: ZONE_PALETTE[idx % ZONE_PALETTE.length] }}
                            />
                            <span className="font-medium text-slate-800 truncate">{z.area}</span>
                          </div>
                          <div className="font-mono tabular-nums text-slate-600 shrink-0">
                            {z.ordersCount} ord · {z.traysSold} tr ·{' '}
                            <strong className="text-slate-900">{shareVal}%</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-lg p-6">
                  Zone share breakdown appears once orders exist in the selected timeframe.
                </div>
              )}
            </section>
          </div>

          {/* High-Density Mombasa Delivery Zone Ledger */}
          <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Mombasa Delivery Zones Performance Table
              </h3>
              <span className="text-xs text-slate-500">
                {activeZones.length} active · {data.deliveryZones.length - activeZones.length} untouched in window
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 px-4">Mombasa Zone</th>
                    <th className="py-2.5 px-4 text-right">Zone Fee (KES)</th>
                    <th className="py-2.5 px-4">Dispatch ETA</th>
                    <th className="py-2.5 px-4 text-right">Orders</th>
                    <th className="py-2.5 px-4 text-right">Order Share</th>
                    <th className="py-2.5 px-4 text-right">Trays</th>
                    <th className="py-2.5 px-4 text-right">Eggs Rev (KES)</th>
                    <th className="py-2.5 px-4 text-right">Total Sales (KES)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.deliveryZones.map((z) => (
                    <tr
                      key={z.area}
                      className={`hover:bg-slate-50/70 ${z.ordersCount === 0 ? 'text-slate-400' : 'text-slate-800'}`}
                    >
                      <td className="py-2.5 px-4 font-semibold">{z.area}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {z.deliveryFee.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4">{z.etaHours}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{z.ordersCount}</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">{z.orderSharePct}%</td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {z.traysSold.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                        {z.eggsRevenue.toLocaleString()}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono font-bold tabular-nums">
                        {z.totalRevenue.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
