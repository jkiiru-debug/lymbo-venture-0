import React, { createContext, useContext, useState, useEffect, useCallback, useRef, ReactNode } from 'react';
import { ShieldAlert, Lock, Clock, AlertTriangle, ArrowRight, RefreshCw } from 'lucide-react';
import { getStoredToken, setStoredToken } from '../utils/lymboApi';

export const SUPER_ADMIN_LOCKED_EMAIL = 'jkiiru8251@gmail.com';
const SUPER_ADMIN_SCREEN_TABS = ['audit', 'backups', 'outbox', 'staff'];

export async function reportSecurityAlert(payload: {
  attemptedScreen: string;
  requiredPermission?: string;
  type?: 'privilege_escalation' | 'admin_screen_access';
  reason?: string;
}): Promise<void> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    await fetch('/api/security/audit-alert', {
      method: 'POST',
      credentials: 'include',
      headers,
      body: JSON.stringify(payload),
    });
  } catch {
    // non-blocking telemetry
  }
}

export interface StaffPermissions {
  canManageOrders?: boolean;
  canCreateOrders?: boolean;
  canEditOrders?: boolean;
  canDeleteOrders?: boolean;
  canEditPrices?: boolean;
  canUpdateDeliveryStatus?: boolean;
  canReceiveStock?: boolean;
  canViewManifest?: boolean;
  canReconcileAccounts?: boolean;
  canViewReports?: boolean;
  canViewSupport?: boolean;
  canResolveSupport?: boolean;
  canManageStaff?: boolean;
  canViewStaff?: boolean;
  canViewAuditLogs?: boolean;
  canManageBackups?: boolean;
  canManageSettings?: boolean;
  [key: string]: boolean | undefined;
}

export interface StaffUser {
  id: string;
  numericId?: number | null;
  email: string;
  name: string;
  full_name?: string;
  role: string;
  status: string;
  department?: string;
  requested_position?: string | null;
  isApproved: boolean;
  isSuperAdmin?: boolean;
  allowedTabs: string[];
  defaultTab: string;
  permissionStrings?: string[];
  permissions: StaffPermissions;
}

export interface RoleGuardContextType {
  user: StaffUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isSuperAdmin: boolean;
  error: string | null;
  allowedTabs: string[];
  permissions: StaffPermissions;
  refetchUser: () => Promise<StaffUser | null>;
  logout: () => Promise<void>;
  isTabAuthorized: (tab: string, requiredPermission?: string) => boolean;
  hasPermissionString: (perm: string) => boolean;
}

const RoleGuardContext = createContext<RoleGuardContextType>({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  isSuperAdmin: false,
  error: null,
  allowedTabs: [],
  permissions: {},
  refetchUser: async () => null,
  logout: async () => {},
  isTabAuthorized: () => false,
  hasPermissionString: () => false,
});

export const TAB_PERMISSION_MATRIX: Record<string, string> = {
  orders: 'orders:read',
  analytics: 'canViewReports',
  'daily-summary': 'canViewReports',
  dispatch: 'dispatch:read',
  accounts: 'accounts:read',
  support: 'support:read',
  staff: 'staff:read',
  'email-audit': 'orders:read',
  audit: 'audit:read',
  backups: 'backup:manage',
  outbox: 'settings:manage',
};

export const RoleGuardProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<StaffUser | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const fetchCurrentUser = useCallback(async (): Promise<StaffUser | null> => {
    setIsLoading(true);
    setError(null);
    try {
      const headers: Record<string, string> = {
        Accept: 'application/json',
        'Cache-Control': 'no-cache',
        'X-Requested-With': 'XMLHttpRequest',
      };
      const token = getStoredToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const res = await fetch('/api/admin/me', {
        headers,
        credentials: 'include',
      });

      if (res.status === 401) {
        setStoredToken(null);
        setIsAuthenticated(false);
        setUser(null);
        setIsLoading(false);
        return null;
      }

      if (!res.ok) {
        throw new Error(`Server returned HTTP ${res.status}`);
      }

      const data = await res.json();
      if (data && data.authenticated && data.user) {
        setUser(data.user);
        setIsAuthenticated(true);
        setIsLoading(false);
        return data.user;
      }

      setIsAuthenticated(false);
      setUser(null);
      setIsLoading(false);
      return null;
    } catch (err: any) {
      setError(err?.message || 'Unable to verify staff session');
      setIsAuthenticated(false);
      setUser(null);
      setIsLoading(false);
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      const token = getStoredToken();
      const logoutHeaders: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
      if (token) logoutHeaders.Authorization = `Bearer ${token}`;
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers: logoutHeaders,
      });
    } catch {
      // ignore network failures during logout
    } finally {
      setStoredToken(null);
      setIsAuthenticated(false);
      setUser(null);
      window.dispatchEvent(new CustomEvent('lymbo:session-updated'));
    }
  }, []);

  useEffect(() => {
    fetchCurrentUser();
    const handleReverify = () => {
      fetchCurrentUser();
    };
    window.addEventListener('focus', handleReverify);
    window.addEventListener('lymbo:session-updated', handleReverify);
    return () => {
      window.removeEventListener('focus', handleReverify);
      window.removeEventListener('lymbo:session-updated', handleReverify);
    };
  }, [fetchCurrentUser]);

  const hasPermissionString = useCallback(
    (perm: string): boolean => {
      if (!user || !user.isApproved || user.status !== 'active') return false;
      if (user.role === 'admin') return true;
      return Boolean(user.permissionStrings?.includes(perm));
    },
    [user]
  );

  const isTabAuthorized = useCallback(
    (tab: string, requiredPermission?: string): boolean => {
      if (!user || !user.isApproved || user.status !== 'active') {
        return false;
      }
      if (['audit', 'backups', 'outbox'].includes(tab) && !user.isSuperAdmin) {
        return false;
      }
      if (user.role === 'admin' && user.isSuperAdmin) {
        return true;
      }
      const tabsList = user.allowedTabs || [];
      if (!tabsList.includes(tab)) {
        return false;
      }
      const matrixPerm = TAB_PERMISSION_MATRIX[tab];
      if (matrixPerm && user.permissionStrings && !user.permissionStrings.includes(matrixPerm)) {
        return false;
      }
      if (requiredPermission) {
        if (requiredPermission.includes(':')) {
          return Boolean(user.permissionStrings?.includes(requiredPermission));
        }
        return Boolean(user.permissions?.[requiredPermission]);
      }
      return true;
    },
    [user]
  );

  const value: RoleGuardContextType = {
    user,
    isLoading,
    isAuthenticated,
    isSuperAdmin: Boolean(user?.isSuperAdmin),
    error,
    allowedTabs: user?.allowedTabs || [],
    permissions: user?.permissions || {},
    refetchUser: fetchCurrentUser,
    logout,
    isTabAuthorized,
    hasPermissionString,
  };

  return <RoleGuardContext.Provider value={value}>{children}</RoleGuardContext.Provider>;
};

export function useRoleGuard(tab?: string, requiredPermission?: string) {
  const context = useContext(RoleGuardContext);
  const isAuthorized = tab ? context.isTabAuthorized(tab, requiredPermission) : false;
  return {
    ...context,
    isAuthorized,
  };
}

export const AwaitingApprovalView: React.FC<{
  status?: string;
  email?: string;
  requestedPosition?: string | null;
  onRefresh?: () => void;
  onBackToStore?: () => void;
}> = ({ status = 'pending_approval', email, requestedPosition, onRefresh, onBackToStore }) => (
  <div className="bg-amber-50 border border-amber-300 rounded-xl p-8 text-center my-6 max-w-xl mx-auto">
    <div className="inline-flex p-3 bg-amber-100 rounded-full text-amber-700 mb-3">
      <Clock className="w-8 h-8" />
    </div>
    <h3 className="text-lg font-bold text-amber-950 mb-2">
      {status === 'pending_verification'
        ? 'Email Verification Required'
        : status === 'rejected'
        ? 'Application Not Approved'
        : status === 'suspended'
        ? 'Account Suspended'
        : 'Awaiting Administrator Approval'}
    </h3>
    <p className="text-sm text-amber-900 max-w-md mx-auto mb-4 leading-relaxed">
      {status === 'pending_verification'
        ? 'Please complete email verification with your 6-digit code before administrator review.'
        : status === 'rejected'
        ? 'Your staff onboarding request was declined by an administrator.'
        : status === 'suspended'
        ? 'This staff account is currently suspended. Contact the System Administrator.'
        : 'Your email address is verified. An Administrator or Operations Manager must confirm your account and assign an operational role before portal access is granted.'}
    </p>
    <div className="inline-flex flex-wrap items-center justify-center gap-2 bg-white border border-amber-200 text-xs px-3 py-1.5 rounded-lg text-amber-950 font-mono mb-5">
      <span>Status: <strong>{status}</strong></span>
      {requestedPosition && <span>· Requested: <strong>{requestedPosition}</strong></span>}
      {email && <span>· {email}</span>}
    </div>
    <div className="flex flex-wrap items-center justify-center gap-3">
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          className="inline-flex items-center gap-2 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Check Approval Status</span>
        </button>
      )}
      {onBackToStore && (
        <button
          type="button"
          onClick={onBackToStore}
          className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-amber-100 text-amber-950 border border-amber-300 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <span>Return to Storefront</span>
        </button>
      )}
    </div>
  </div>
);

export interface RoleGuardProps {
  tab: string;
  requiredPermission?: string;
  fallback?: ReactNode;
  onUnauthorized?: (reason: string) => void;
  children: ReactNode;
}

export const RoleGuard: React.FC<RoleGuardProps> = ({
  tab,
  requiredPermission,
  fallback,
  onUnauthorized,
  children,
}) => {
  const { user, isLoading, isAuthenticated, isTabAuthorized, refetchUser } = useContext(RoleGuardContext);
  const reportedKeyRef = useRef<string | null>(null);

  const authorized = isTabAuthorized(tab, requiredPermission);
  const isSuperAdminEmailMatch =
    Boolean(user?.email && user.email.trim().toLowerCase() === SUPER_ADMIN_LOCKED_EMAIL && user.role === 'admin');
  const isSuperAdminConfigTab = SUPER_ADMIN_SCREEN_TABS.includes(tab);

  useEffect(() => {
    if (!isLoading && !authorized) {
      const reason = !isAuthenticated
        ? 'unauthenticated'
        : !user?.isApproved
        ? 'pending_approval'
        : !isSuperAdminEmailMatch && ['audit', 'backups', 'outbox'].includes(tab)
        ? 'super_admin_email_mismatch'
        : 'role_restricted';

      if (onUnauthorized) {
        onUnauthorized(reason);
      }

      if (isAuthenticated && user) {
        const alertKey = `${user.id}:${tab}:${reason}`;
        if (reportedKeyRef.current !== alertKey) {
          reportedKeyRef.current = alertKey;
          void reportSecurityAlert({
            attemptedScreen: tab,
            requiredPermission: requiredPermission || TAB_PERMISSION_MATRIX[tab],
            type: isSuperAdminConfigTab ? 'privilege_escalation' : 'admin_screen_access',
            reason,
          });
        }
      }
    }
  }, [
    isLoading,
    authorized,
    isAuthenticated,
    user,
    tab,
    requiredPermission,
    isSuperAdminEmailMatch,
    isSuperAdminConfigTab,
    onUnauthorized,
  ]);

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-10 bg-slate-50 border border-slate-200 rounded-xl text-slate-600 my-4">
        <RefreshCw className="w-7 h-7 text-emerald-700 animate-spin mb-3" />
        <p className="text-sm font-semibold text-slate-800">Verifying Role Permissions...</p>
      </div>
    );
  }

  if (authorized) {
    return <>{children}</>;
  }

  if (fallback) {
    return <>{fallback}</>;
  }

  if (!isAuthenticated || !user) {
    return (
      <div className="bg-amber-50 border border-amber-300 rounded-xl p-8 text-center my-6">
        <div className="inline-flex p-3 bg-amber-100 rounded-full text-amber-700 mb-3">
          <Lock className="w-7 h-7" />
        </div>
        <h3 className="text-lg font-bold text-amber-950 mb-1">Staff Authentication Required</h3>
        <p className="text-sm text-amber-900 max-w-md mx-auto mb-4">
          The <strong>{tab.toUpperCase()}</strong> workspace requires an active Lymbo Ventures staff session.
        </p>
        <button
          type="button"
          onClick={() => {
            if (typeof (window as any).openAdminPortal === 'function') {
              (window as any).openAdminPortal();
            } else {
              refetchUser();
            }
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <span>Open Staff Login</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  if (!user.isApproved || user.status !== 'active') {
    return (
      <AwaitingApprovalView
        status={user.status}
        email={user.email}
        requestedPosition={user.requested_position}
        onRefresh={() => refetchUser()}
      />
    );
  }

  return (
    <div className="bg-rose-50 border border-rose-200 rounded-xl p-8 text-center my-6">
      <div className="inline-flex p-3 bg-rose-100 rounded-full text-rose-700 mb-3">
        <ShieldAlert className="w-7 h-7" />
      </div>
      <h3 className="text-lg font-bold text-rose-950 mb-1">
        {isSuperAdminConfigTab ? 'Security Alert: Super-Admin Configuration Restricted' : 'Access Restricted by Role Policy'}
      </h3>
      <p className="text-sm text-rose-900 max-w-lg mx-auto mb-4 leading-relaxed">
        Your signed-in session (<strong>{user.email}</strong> · <strong>{user.role.replace('_', ' ')}</strong>) is not
        authorized for the <strong>{tab.toUpperCase()}</strong> module.
        {['audit', 'backups', 'outbox'].includes(tab) && (
          <> Access to system configuration screens is locked exclusively to <strong>{SUPER_ADMIN_LOCKED_EMAIL}</strong>.</>
        )}{' '}
        This attempt has been flagged in the security audit trail.
      </p>

      <div className="bg-white border border-rose-200 rounded-lg p-3 max-w-md mx-auto text-left text-xs mb-5">
        <div className="flex items-center gap-1.5 font-semibold text-rose-900 mb-1.5">
          <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
          <span>Authorized Modules for Your Role:</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {user.allowedTabs && user.allowedTabs.length > 0 ? (
            user.allowedTabs.map((t) => (
              <span
                key={t}
                className="px-2 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded font-mono font-medium text-[11px]"
              >
                {t}
              </span>
            ))
          ) : (
            <span className="text-rose-600">None assigned</span>
          )}
        </div>
      </div>

      <div className="flex justify-center gap-3">
        {user.defaultTab && (
          <button
            type="button"
            onClick={() => {
              if (typeof (window as any).switchAdminTab === 'function') {
                (window as any).switchAdminTab(user.defaultTab);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <span>Go to {user.defaultTab.toUpperCase()}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => refetchUser()}
          className="inline-flex items-center gap-2 px-3 py-2 bg-white hover:bg-rose-50 text-rose-800 border border-rose-300 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Re-verify</span>
        </button>
      </div>
    </div>
  );
};

export function withRoleGuard<P extends object>(
  WrappedComponent: React.ComponentType<P>,
  tab: string,
  options?: {
    requiredPermission?: string;
    fallback?: ReactNode;
    onUnauthorized?: (reason: string) => void;
  }
): React.FC<P> {
  const ComponentWithRoleGuard: React.FC<P> = (props: P) => (
    <RoleGuard
      tab={tab}
      requiredPermission={options?.requiredPermission}
      fallback={options?.fallback}
      onUnauthorized={options?.onUnauthorized}
    >
      <WrappedComponent {...props} />
    </RoleGuard>
  );
  const displayName = WrappedComponent.displayName || WrappedComponent.name || 'Component';
  ComponentWithRoleGuard.displayName = `withRoleGuard(${displayName}, '${tab}')`;
  return ComponentWithRoleGuard;
}

export default RoleGuard;
