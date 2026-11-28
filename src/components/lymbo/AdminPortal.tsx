import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  BarChart3,
  Camera,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  FileSearch,
  FileText,
  KeyRound,
  LogOut,
  Mail,
  MailCheck,
  MessageSquare,
  Percent,
  ShoppingCart,
  Tag,
  Truck,
  Users,
  X,
} from 'lucide-react';
import lymboLogoUrl from '../../assets/images/lymbo_logo.svg';
import { AwaitingApprovalView, RoleGuard, reportSecurityAlert, useRoleGuard } from '../RoleGuard';
import { OrdersTabPanel } from './OrdersTabPanel';
import { PricingManagerPanel } from './PricingManagerPanel';
import { DispatchTabPanel } from './DispatchTabPanel';
import { AccountsTabPanel } from './AccountsTabPanel';
import { EmailAuditLogPanel } from './EmailAuditLogPanel';
import { SalesAnalyticsPanel } from './SalesAnalyticsPanel';
import { DailySummaryReportPanel } from './DailySummaryReportPanel';
import {
  AuditTabPanel,
  BackupsTabPanel,
  OutboxTabPanel,
  StaffTabPanel,
  SupportTabPanel,
} from './GovernanceTabPanels';
import { apiFetch, getStoredToken } from '../../utils/lymboApi';

interface TabMeta {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const ALL_TABS: TabMeta[] = [
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'analytics', label: 'Sales & Zone Analytics', icon: BarChart3 },
  { id: 'daily-summary', label: 'Daily Summary PDF', icon: FileText },
  { id: 'dispatch', label: 'Dispatch & Stock', icon: Truck },
  { id: 'accounts', label: 'Accounts & LPOs', icon: Banknote },
  { id: 'support', label: 'Support Tickets', icon: MessageSquare },
  { id: 'staff', label: 'Staff & Approvals', icon: Users },
  { id: 'audit', label: 'Audit Trail', icon: FileSearch },
  { id: 'email-audit', label: 'Email Audit Log', icon: MailCheck },
  { id: 'backups', label: 'Backups', icon: Database },
  { id: 'outbox', label: 'Email Outbox', icon: Mail },
];

type NavGroupId = 'sales' | 'operations' | 'customer_content' | 'governance';

interface NavGroupItem {
  key: string;
  tabId: string;
  subTab?: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  testId?: string;
}

interface NavGroupDef {
  id: NavGroupId;
  label: string;
  items: NavGroupItem[];
}

const NAV_GROUPS: NavGroupDef[] = [
  {
    id: 'sales',
    label: 'Sales & Pricing',
    items: [
      { key: 'orders:orders', tabId: 'orders', subTab: 'orders', label: 'Orders Queue', icon: ShoppingCart },
      {
        key: 'orders:pricing',
        tabId: 'orders',
        subTab: 'pricing',
        label: 'Store Pricing',
        icon: Tag,
        testId: 'admin-nav-store-pricing',
      },
      {
        key: 'analytics',
        tabId: 'analytics',
        label: 'Sales & Zone Analytics',
        icon: BarChart3,
        testId: 'admin-nav-analytics',
      },
      {
        key: 'daily-summary',
        tabId: 'daily-summary',
        label: 'Daily Summary PDF',
        icon: FileText,
        testId: 'admin-nav-daily-summary',
      },
    ],
  },
  {
    id: 'operations',
    label: 'Logistics & Finance',
    items: [
      { key: 'dispatch', tabId: 'dispatch', label: 'Dispatch & Stock', icon: Truck },
      { key: 'accounts', tabId: 'accounts', label: 'Accounts & LPOs', icon: Banknote },
    ],
  },
  {
    id: 'customer_content',
    label: 'Customer & Content',
    items: [
      { key: 'support:tickets', tabId: 'support', subTab: 'tickets', label: 'Support Tickets', icon: MessageSquare },
      { key: 'support:testimonials', tabId: 'support', subTab: 'testimonials', label: 'Testimonials & Photos', icon: Camera },
      { key: 'support:offers', tabId: 'support', subTab: 'offers', label: 'Seasonal Offers', icon: Percent },
    ],
  },
  {
    id: 'governance',
    label: 'Governance & System',
    items: [
      { key: 'staff', tabId: 'staff', label: 'Staff & Approvals', icon: Users },
      { key: 'email-audit', tabId: 'email-audit', label: 'Email Audit Log', icon: MailCheck, testId: 'admin-nav-email-audit' },
      { key: 'audit', tabId: 'audit', label: 'Audit Trail', icon: FileSearch },
      { key: 'backups', tabId: 'backups', label: 'Backups', icon: Database },
      { key: 'outbox', tabId: 'outbox', label: 'Email Outbox', icon: Mail },
    ],
  },
];

const NAV_GROUP_STORAGE_KEY = 'lymbo_admin_nav_groups_v1';

const DEFAULT_GROUP_STATE: Record<NavGroupId, boolean> = {
  sales: true,
  operations: true,
  customer_content: true,
  governance: true,
};

function loadInitialGroupState(): Record<NavGroupId, boolean> {
  try {
    const raw = localStorage.getItem(NAV_GROUP_STORAGE_KEY);
    if (!raw) return DEFAULT_GROUP_STATE;
    const parsed = JSON.parse(raw);
    return {
      sales: typeof parsed.sales === 'boolean' ? parsed.sales : true,
      operations: typeof parsed.operations === 'boolean' ? parsed.operations : true,
      customer_content: typeof parsed.customer_content === 'boolean' ? parsed.customer_content : true,
      governance: typeof parsed.governance === 'boolean' ? parsed.governance : true,
    };
  } catch {
    return DEFAULT_GROUP_STATE;
  }
}

export interface AdminPortalProps {
  onBackToStore: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({ onBackToStore, onOpenAuth }) => {
  const { user, isLoading, isAuthenticated, allowedTabs, refetchUser, logout } = useRoleGuard();
  const [activeTab, setActiveTab] = useState<string>('orders');
  const [ordersSubTab, setOrdersSubTab] = useState<'orders' | 'pricing'>('orders');
  const [supportSubTab, setSupportSubTab] = useState<'tickets' | 'testimonials' | 'offers'>('tickets');
  const [expandedGroups, setExpandedGroups] = useState<Record<NavGroupId, boolean>>(loadInitialGroupState);
  const unapprovedAlertSentRef = useRef<string | null>(null);
  const mainPaneRef = useRef<HTMLElement | null>(null);

  // Change password dialog state
  const [showPwModal, setShowPwModal] = useState(false);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [exportNotice, setExportNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const persistExpandedGroups = useCallback((next: Record<NavGroupId, boolean>) => {
    try {
      localStorage.setItem(NAV_GROUP_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  }, []);

  const toggleGroup = useCallback(
    (groupId: NavGroupId) => {
      setExpandedGroups((prev) => {
        const next = { ...prev, [groupId]: !prev[groupId] };
        persistExpandedGroups(next);
        return next;
      });
    },
    [persistExpandedGroups]
  );

  const scrollAndFocusRightPane = useCallback(() => {
    window.requestAnimationFrame(() => {
      const pane = mainPaneRef.current;
      if (!pane) return;
      const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
      if (isDesktop) {
        pane.scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        pane.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
      pane.focus({ preventScroll: true });
    });
  }, []);

  const activateNavItem = useCallback(
    (tabId: string, subTab?: string) => {
      if (tabId === 'orders') {
        setOrdersSubTab(subTab === 'pricing' ? 'pricing' : 'orders');
      }
      if (tabId === 'support') {
        if (subTab === 'testimonials' || subTab === 'offers' || subTab === 'tickets') {
          setSupportSubTab(subTab);
        } else {
          setSupportSubTab('tickets');
        }
      }
      setActiveTab(tabId);

      // Auto-expand the parent group for clarity when navigated programmatically or via item
      const owningGroup = NAV_GROUPS.find((g) => g.items.some((i) => i.tabId === tabId));
      if (owningGroup) {
        setExpandedGroups((prev) => {
          if (prev[owningGroup.id]) return prev;
          const next = { ...prev, [owningGroup.id]: true };
          persistExpandedGroups(next);
          return next;
        });
      }

      scrollAndFocusRightPane();
    },
    [persistExpandedGroups, scrollAndFocusRightPane]
  );

  // Sync active tab to URL ?tab= or user's authorized defaultTab; allow RoleGuard to trap & log unauthorized direct tab access
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab =
      params.get('tab') ||
      (window.location.pathname.toLowerCase().startsWith('/admin/config') ? 'audit' : null);
    if (requestedTab && ALL_TABS.some((t) => t.id === requestedTab)) {
      setActiveTab(requestedTab);
      return;
    }
    if (user?.allowedTabs && user.allowedTabs.length > 0) {
      if (!user.allowedTabs.includes(activeTab)) {
        setActiveTab(user.defaultTab || user.allowedTabs[0]);
      }
    }
  }, [user]);

  useEffect(() => {
    if (!isLoading && isAuthenticated && user && (!user.isApproved || user.status !== 'active')) {
      const key = `${user.id}:${user.status}`;
      if (unapprovedAlertSentRef.current !== key) {
        unapprovedAlertSentRef.current = key;
        void reportSecurityAlert({
          attemptedScreen: '/admin',
          type: 'admin_screen_access',
          reason: `unapproved_account_${user.status}`,
        });
      }
    }
  }, [isLoading, isAuthenticated, user]);

  useEffect(() => {
    (window as any).switchAdminTab = (tabId: string) => {
      if (user && !allowedTabs.includes(tabId)) {
        void reportSecurityAlert({
          attemptedScreen: tabId,
          type: ['audit', 'backups', 'outbox', 'staff'].includes(tabId)
            ? 'privilege_escalation'
            : 'admin_screen_access',
          reason: 'direct_tab_switch_attempt',
        });
      }
      activateNavItem(tabId);
    };
    return () => {
      delete (window as any).switchAdminTab;
    };
  }, [user, allowedTabs, activateNavItem]);

  const visibleNavGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => allowedTabs.includes(item.tabId)),
      })).filter((group) => group.items.length > 0),
    [allowedTabs]
  );

  const isNavItemActive = (item: NavGroupItem) => {
    if (item.tabId === 'orders') {
      return activeTab === 'orders' && ordersSubTab === (item.subTab === 'pricing' ? 'pricing' : 'orders');
    }
    if (item.tabId === 'support') {
      return activeTab === 'support' && supportSubTab === (item.subTab || 'tickets');
    }
    return activeTab === item.tabId;
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwMsg(null);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ old_password: oldPw, new_password: newPw }),
      });
      setPwMsg({ type: 'ok', text: 'Password updated successfully.' });
      setOldPw('');
      setNewPw('');
    } catch (err: any) {
      setPwMsg({ type: 'err', text: err?.message || 'Password update failed' });
    }
  };

  const canExportDatasets = Boolean(
    user &&
      (user.isSuperAdmin ||
        allowedTabs.includes('orders') ||
        allowedTabs.includes('dispatch') ||
        allowedTabs.includes('accounts'))
  );

  const activeTabLabel = useMemo(() => {
    if (activeTab === 'orders' && ordersSubTab === 'pricing') return 'Store Pricing';
    if (activeTab === 'support' && supportSubTab === 'testimonials') return 'Testimonials & Photos';
    if (activeTab === 'support' && supportSubTab === 'offers') return 'Seasonal Offers';
    return ALL_TABS.find((t) => t.id === activeTab)?.label || 'Operations';
  }, [activeTab, ordersSubTab, supportSubTab]);

  const handleExportOrdersAndInventoryCsv = async () => {
    setExportingCsv(true);
    setExportNotice(null);
    try {
      const headers: Record<string, string> = {
        Accept: 'text/csv',
        'X-Requested-With': 'XMLHttpRequest',
      };
      const token = getStoredToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
      const res = await fetch('/api/reports/export-datasets.csv', {
        credentials: 'include',
        headers,
      });
      if (!res.ok) {
        let msg = `Export failed (HTTP ${res.status})`;
        try {
          const errJson = await res.json();
          if (errJson?.error) msg = errJson.error;
        } catch {
          // ignore
        }
        throw new Error(msg);
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      const fileDate = new Date().toISOString().slice(0, 10);
      a.href = url;
      a.download = `lymbo-orders-inventory-${fileDate}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setExportNotice({
        type: 'ok',
        text: `Downloaded lymbo-orders-inventory-${fileDate}.csv for offline bookkeeping.`,
      });
    } catch (err: any) {
      setExportNotice({
        type: 'err',
        text: err?.message || 'Unable to export orders and inventory CSV',
      });
    } finally {
      setExportingCsv(false);
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-sm w-full shadow-xs">
          <div className="w-8 h-8 border-2 border-[#145A32] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-800">Loading Staff Session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 max-w-md w-full text-center shadow-sm space-y-4">
          <img src={lymboLogoUrl} alt="Lymbo Ventures" className="w-14 h-14 mx-auto" />
          <h1 className="font-display text-2xl font-bold text-slate-900">Lymbo Ventures Staff Portal</h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Sign in with your approved staff credentials to access your role-authorized operations workspace.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onOpenAuth('login')}
              className="px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-sm font-semibold rounded-xl"
            >
              Staff Sign In
            </button>
            <button
              type="button"
              onClick={() => onOpenAuth('register')}
              className="px-4 py-2.5 border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl"
            >
              Join Staff
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              className="px-4 py-2.5 text-slate-500 hover:text-slate-900 text-sm font-medium"
            >
              Back to Storefront
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user.isApproved || user.status !== 'active') {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <AwaitingApprovalView
          status={user.status}
          email={user.email}
          requestedPosition={user.requested_position}
          onRefresh={() => refetchUser()}
          onBackToStore={onBackToStore}
        />
      </div>
    );
  }

  return (
    <div
      className="min-h-screen lg:h-screen lg:overflow-hidden bg-slate-50 flex flex-col lg:flex-row"
      onContextMenu={(e) => {
        const target = e.target as HTMLElement | null;
        const allowSelect = Boolean(
          target &&
            (target.tagName === 'INPUT' ||
              target.tagName === 'TEXTAREA' ||
              target.tagName === 'SELECT' ||
              target.isContentEditable)
        );
        if (!allowSelect) {
          e.preventDefault();
        }
      }}
    >
      {/* Left Navigation Sidebar (sticky & independently scrollable on desktop) */}
      <aside className="w-full lg:w-72 bg-[#0E3F23] text-white flex flex-col shrink-0 lg:h-screen lg:sticky lg:top-0">
        <div className="p-5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src={lymboLogoUrl} alt="Lymbo Ventures" className="w-9 h-9 bg-white rounded-lg p-0.5 shrink-0" />
            <div className="truncate">
              <div className="font-display font-bold text-sm leading-tight truncate">Lymbo Ventures</div>
              <div className="text-[11px] text-emerald-200 truncate">Enterprise Portal</div>
            </div>
          </div>
        </div>

        {/* User Role Identity Card */}
        <div className="px-4 py-3.5 bg-black/15 border-b border-white/10 shrink-0">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-bold text-white truncate">{user.name}</div>
            {user.isSuperAdmin && (
              <span className="px-1.5 py-0.5 bg-[#F5B700] text-[#112416] text-[10px] font-bold rounded font-mono shrink-0">
                SUPER ADMIN
              </span>
            )}
          </div>
          <div className="text-[11px] text-emerald-200 font-mono mt-0.5 uppercase">
            {user.isSuperAdmin ? 'super-admin (reserved)' : user.role.replace('_', ' ')}
          </div>
          {user.department && <div className="text-[11px] text-emerald-300/80 truncate">{user.department}</div>}
        </div>

        {/* Collapsible Dropdown Navigation Groups */}
        <nav
          aria-label="Admin Navigation Groups"
          className="flex-1 p-3 space-y-2 overflow-y-auto"
        >
          {visibleNavGroups.map((group) => {
            const isExpanded = expandedGroups[group.id];
            const hasActiveChild = group.items.some((item) => isNavItemActive(item));
            return (
              <div
                key={group.id}
                data-testid={`admin-nav-group-${group.id}`}
                className="rounded-xl bg-black/10 border border-white/10 overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  data-testid={`admin-nav-group-toggle-${group.id}`}
                  onClick={() => toggleGroup(group.id)}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-[11px] font-bold uppercase tracking-wider transition-colors text-left ${
                    hasActiveChild
                      ? 'text-[#F5B700] bg-white/5'
                      : 'text-emerald-200 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  <span className="truncate">{group.label}</span>
                  {isExpanded ? (
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 transition-transform" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0 transition-transform" />
                  )}
                </button>

                {isExpanded && (
                  <div className="px-2 pb-2 pt-0.5 space-y-1">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item);
                      return (
                        <button
                          key={item.key}
                          type="button"
                          data-testid={item.testId || `admin-nav-${item.key}`}
                          onClick={() => activateNavItem(item.tabId, item.subTab)}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap text-left ${
                            active
                              ? 'bg-[#F5B700] text-[#112416]'
                              : 'text-emerald-100 hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {/* Footer Actions */}
        <div className="p-3 border-t border-white/10 space-y-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setPwMsg(null);
              setShowPwModal(true);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-emerald-100 hover:bg-white/10 rounded-lg"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Change Password</span>
          </button>
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-emerald-100 hover:bg-white/10 rounded-lg"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Public Storefront</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await logout();
              onBackToStore();
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/20 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area (independently scrollable & automatically scrolled/focused on nav clicks) */}
      <main
        ref={mainPaneRef}
        tabIndex={-1}
        data-testid="admin-right-content-pane"
        className="flex-1 min-w-0 lg:h-screen lg:overflow-y-auto focus:outline-none p-4 sm:p-6 lg:p-8"
      >
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-slate-200">
            <div className="text-xs text-slate-500 flex items-center gap-2">
              <span>Admin Portal</span>
              <span aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900">{activeTabLabel}</span>
            </div>
            {canExportDatasets && (
              <button
                type="button"
                disabled={exportingCsv}
                onClick={() => void handleExportOrdersAndInventoryCsv()}
                data-testid="admin-export-datasets-csv"
                className="inline-flex items-center gap-2 px-3.5 py-2 bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 text-xs font-semibold rounded-lg whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5 text-[#145A32]" />
                <span>{exportingCsv ? 'Exporting CSV...' : 'Export Orders & Inventory CSV'}</span>
              </button>
            )}
          </div>

          {exportNotice && (
            <div
              className={`mb-4 px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between ${
                exportNotice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <span>{exportNotice.text}</span>
              <button type="button" onClick={() => setExportNotice(null)} aria-label="Dismiss notice">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'orders' && (
            <RoleGuard tab="orders" requiredPermission="orders:read">
              {ordersSubTab === 'pricing' ? <PricingManagerPanel /> : <OrdersTabPanel />}
            </RoleGuard>
          )}
          {activeTab === 'analytics' && (
            <RoleGuard tab="analytics" requiredPermission="canViewReports">
              <SalesAnalyticsPanel />
            </RoleGuard>
          )}
          {activeTab === 'daily-summary' && (
            <RoleGuard tab="daily-summary" requiredPermission="canViewReports">
              <DailySummaryReportPanel />
            </RoleGuard>
          )}
          {activeTab === 'dispatch' && (
            <RoleGuard tab="dispatch" requiredPermission="dispatch:read">
              <DispatchTabPanel />
            </RoleGuard>
          )}
          {activeTab === 'accounts' && (
            <RoleGuard tab="accounts" requiredPermission="accounts:read">
              <AccountsTabPanel />
            </RoleGuard>
          )}
          {activeTab === 'support' && (
            <RoleGuard tab="support" requiredPermission="support:read">
              <SupportTabPanel key={supportSubTab} initialSubTab={supportSubTab} />
            </RoleGuard>
          )}
          {activeTab === 'staff' && (
            <RoleGuard tab="staff" requiredPermission="staff:read">
              <StaffTabPanel />
            </RoleGuard>
          )}
          {activeTab === 'email-audit' && (
            <RoleGuard tab="email-audit" requiredPermission="orders:read">
              <EmailAuditLogPanel />
            </RoleGuard>
          )}
          {activeTab === 'audit' && (
            <RoleGuard tab="audit" requiredPermission="audit:read">
              <AuditTabPanel />
            </RoleGuard>
          )}
          {activeTab === 'backups' && (
            <RoleGuard tab="backups" requiredPermission="backup:manage">
              <BackupsTabPanel />
            </RoleGuard>
          )}
          {activeTab === 'outbox' && (
            <RoleGuard tab="outbox" requiredPermission="settings:manage">
              <OutboxTabPanel />
            </RoleGuard>
          )}
        </div>
      </main>

      {/* Change Password Modal */}
      {showPwModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4">
          <div className="bg-white rounded-2xl border border-slate-200 max-w-sm w-full p-6 space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900">Change Staff Password</h3>
              <button type="button" onClick={() => setShowPwModal(false)}>
                <X className="w-5 h-5 text-slate-400" />
              </button>
            </div>
            {pwMsg && (
              <div
                className={`p-3 rounded-lg text-xs ${
                  pwMsg.type === 'ok'
                    ? 'bg-emerald-50 text-emerald-900 border border-emerald-200'
                    : 'bg-rose-50 text-rose-900 border border-rose-200'
                }`}
              >
                {pwMsg.text}
              </div>
            )}
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                required
                value={oldPw}
                onChange={(e) => setOldPw(e.target.value)}
                placeholder="Current password"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPw}
                onChange={(e) => setNewPw(e.target.value)}
                placeholder="New password (min 8 chars)"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg"
              >
                Update Password
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
