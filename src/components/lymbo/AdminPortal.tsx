import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Database,
  FileSearch,
  KeyRound,
  LogOut,
  Mail,
  MessageSquare,
  ShoppingCart,
  Truck,
  Users,
  X,
} from 'lucide-react';
import lymboLogoUrl from '../../assets/images/lymbo_logo.svg';
import { AwaitingApprovalView, RoleGuard, reportSecurityAlert, useRoleGuard } from '../RoleGuard';
import { OrdersTabPanel } from './OrdersTabPanel';
import { DispatchTabPanel } from './DispatchTabPanel';
import { AccountsTabPanel } from './AccountsTabPanel';
import {
  AuditTabPanel,
  BackupsTabPanel,
  OutboxTabPanel,
  StaffTabPanel,
  SupportTabPanel,
} from './GovernanceTabPanels';
import { apiFetch } from '../../utils/lymboApi';

interface TabMeta {
  id: string;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const ALL_TABS: TabMeta[] = [
  { id: 'orders', label: 'Orders', icon: ShoppingCart },
  { id: 'dispatch', label: 'Dispatch & Stock', icon: Truck },
  { id: 'accounts', label: 'Accounts & LPOs', icon: Banknote },
  { id: 'support', label: 'Support Tickets', icon: MessageSquare },
  { id: 'staff', label: 'Staff & Approvals', icon: Users },
  { id: 'audit', label: 'Audit Trail', icon: FileSearch },
  { id: 'backups', label: 'Backups', icon: Database },
  { id: 'outbox', label: 'Email Outbox', icon: Mail },
];

export interface AdminPortalProps {
  onBackToStore: () => void;
  onOpenAuth: (mode: 'login' | 'register') => void;
}

export const AdminPortal: React.FC<AdminPortalProps> = ({ onBackToStore, onOpenAuth }) => {
  const { user, isLoading, isAuthenticated, allowedTabs, refetchUser, logout } = useRoleGuard();
  const [activeTab, setActiveTab] = useState<string>('orders');
  const unapprovedAlertSentRef = useRef<string | null>(null);

  // Change password dialog state
  const [showPwModal, setShowPwModal] = useState(false);
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [pwMsg, setPwMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Sync active tab to URL ?tab= or user's authorized defaultTab; allow RoleGuard to trap & log unauthorized direct tab access
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const requestedTab = params.get('tab');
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
      setActiveTab(tabId);
    };
    return () => {
      delete (window as any).switchAdminTab;
    };
  }, [user, allowedTabs]);

  const visibleTabs = ALL_TABS.filter((t) => allowedTabs.includes(t.id));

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
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Left Navigation Sidebar */}
      <aside className="w-full lg:w-64 bg-[#0E3F23] text-white flex flex-col shrink-0">
        <div className="p-5 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img src={lymboLogoUrl} alt="Lymbo Ventures" className="w-9 h-9 bg-white rounded-lg p-0.5 shrink-0" />
            <div className="truncate">
              <div className="font-display font-bold text-sm leading-tight truncate">Lymbo Ventures</div>
              <div className="text-[11px] text-emerald-200 truncate">Enterprise Portal</div>
            </div>
          </div>
        </div>

        {/* User Role Identity Card */}
        <div className="px-4 py-3.5 bg-black/15 border-b border-white/10">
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

        {/* Strictly Filtered Sub-Tabs */}
        <nav className="flex-1 p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-visible">
          {visibleTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 text-left ${
                  active
                    ? 'bg-[#F5B700] text-[#112416]'
                    : 'text-emerald-100 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Footer Actions */}
        <div className="p-3 border-t border-white/10 space-y-1.5">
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

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl">
        {activeTab === 'orders' && (
          <RoleGuard tab="orders" requiredPermission="orders:read">
            <OrdersTabPanel />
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
            <SupportTabPanel />
          </RoleGuard>
        )}
        {activeTab === 'staff' && (
          <RoleGuard tab="staff" requiredPermission="staff:read">
            <StaffTabPanel />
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
