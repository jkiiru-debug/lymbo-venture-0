import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  AwaitingApprovalView,
  RoleGuardProvider,
  reportSecurityAlert,
  useRoleGuard,
} from './components/RoleGuard';
import type { StaffUser } from './components/RoleGuard';
import { StorefrontView } from './components/lymbo/StorefrontView';
import { StaffAuthModal } from './components/lymbo/StaffAuthModal';
import { AdminPortal } from './components/lymbo/AdminPortal';

type AppView = 'store' | 'portal' | 'awaiting-approval';

function AppShell() {
  const { isAuthenticated, user, isLoading, refetchUser } = useRoleGuard();
  const unapprovedAlertRef = useRef<string | null>(null);

  const detectRouteView = (): AppView => {
    const p = window.location.pathname.toLowerCase();
    const h = window.location.hash.toLowerCase();
    if (p.startsWith('/awaiting-approval') || h === '#awaiting-approval') {
      return 'awaiting-approval';
    }
    if (p.startsWith('/admin') || p.startsWith('/staff') || h === '#admin' || h === '#staff') {
      return 'portal';
    }
    return 'store';
  };

  const [view, setView] = useState<AppView>(detectRouteView);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');
  const [unapprovedSession, setUnapprovedSession] = useState<{
    email?: string;
    status?: string;
  } | null>(null);

  const openAuth = useCallback((mode: 'login' | 'register') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  }, []);

  const navigateToPortal = useCallback(() => {
    setUnapprovedSession(null);
    setView('portal');
    try {
      window.history.pushState({}, '', '/admin');
    } catch {
      // ignore
    }
  }, []);

  const navigateToAwaitingApproval = useCallback(
    (info?: { email?: string; status?: string }) => {
      if (info) {
        setUnapprovedSession(info);
      }
      setView('awaiting-approval');
      try {
        window.history.pushState({}, '', '/awaiting-approval');
      } catch {
        // ignore
      }
    },
    []
  );

  const navigateToStore = useCallback(() => {
    setUnapprovedSession(null);
    setView('store');
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // ignore
    }
  }, []);

  // Expose global hook for RoleGuard's "Open Staff Login" button
  useEffect(() => {
    (window as any).openAdminPortal = () => {
      openAuth('login');
    };
    return () => {
      delete (window as any).openAdminPortal;
    };
  }, [openAuth]);

  // Handle direct /login, /join-staff, /admin, /staff, /awaiting-approval paths cleanly
  useEffect(() => {
    const syncFromUrl = () => {
      const p = window.location.pathname.toLowerCase();
      const h = window.location.hash.toLowerCase();
      if (p === '/login' || h === '#login') {
        setView('store');
        openAuth('login');
      } else if (p === '/join-staff' || p === '/register' || h === '#join-staff') {
        setView('store');
        openAuth('register');
      } else if (p.startsWith('/awaiting-approval') || h === '#awaiting-approval') {
        setView('awaiting-approval');
      } else if (p.startsWith('/admin') || p.startsWith('/staff') || h === '#admin' || h === '#staff') {
        setView('portal');
      } else {
        setView('store');
      }
    };

    syncFromUrl();
    window.addEventListener('popstate', syncFromUrl);
    window.addEventListener('hashchange', syncFromUrl);
    return () => {
      window.removeEventListener('popstate', syncFromUrl);
      window.removeEventListener('hashchange', syncFromUrl);
    };
  }, [openAuth]);

  // Explicit isApproved routing guard whenever session state resolves or view changes
  useEffect(() => {
    if (isLoading) return;

    if (view === 'portal' && !isAuthenticated) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
      return;
    }

    if (isAuthenticated && user) {
      const isUserApproved = Boolean(user.isApproved && user.status === 'active');

      if (!isUserApproved && view === 'portal') {
        const alertKey = `${user.id}:${user.status}`;
        if (unapprovedAlertRef.current !== alertKey) {
          unapprovedAlertRef.current = alertKey;
          void reportSecurityAlert({
            attemptedScreen: window.location.pathname || '/admin',
            type: 'admin_screen_access',
            reason: `unapproved_staff_redirect_${user.status}`,
          });
        }
        navigateToAwaitingApproval({ email: user.email, status: user.status });
      } else if (isUserApproved && view === 'awaiting-approval') {
        navigateToPortal();
      }
    }
  }, [isLoading, isAuthenticated, user, view, navigateToAwaitingApproval, navigateToPortal]);

  // Explicit post-login router evaluating isApproved status
  const handlePostLoginRouting = useCallback(
    (loggedInUser: StaffUser | null) => {
      setAuthModalOpen(false);
      const targetUser = loggedInUser || user;
      const isApprovedUser = Boolean(targetUser?.isApproved && targetUser?.status === 'active');
      if (isApprovedUser) {
        navigateToPortal();
      } else {
        navigateToAwaitingApproval({
          email: targetUser?.email,
          status: targetUser?.status || 'pending_approval',
        });
      }
    },
    [user, navigateToPortal, navigateToAwaitingApproval]
  );

  const handleUnapprovedLogin = useCallback(
    (info: { email: string; status: string }) => {
      setAuthModalOpen(false);
      navigateToAwaitingApproval(info);
    },
    [navigateToAwaitingApproval]
  );

  // Block casual full-page Save / View-Source shortcuts outside form inputs
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable = Boolean(
        target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable)
      );
      if (isEditable) return;
      if ((e.ctrlKey || e.metaKey) && ['s', 'u'].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  return (
    <>
      {view === 'awaiting-approval' ? (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <AwaitingApprovalView
            status={user?.status || unapprovedSession?.status || 'pending_approval'}
            email={user?.email || unapprovedSession?.email}
            requestedPosition={user?.requested_position}
            onRefresh={() => {
              void refetchUser();
            }}
            onBackToStore={navigateToStore}
          />
        </div>
      ) : view === 'portal' ? (
        isAuthenticated && user && (!user.isApproved || user.status !== 'active') ? (
          <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
            <AwaitingApprovalView
              status={user.status}
              email={user.email}
              requestedPosition={user.requested_position}
              onRefresh={() => {
                void refetchUser();
              }}
              onBackToStore={navigateToStore}
            />
          </div>
        ) : (
          <AdminPortal onBackToStore={navigateToStore} onOpenAuth={openAuth} />
        )
      ) : (
        <StorefrontView
          onOpenAuth={openAuth}
          onOpenPortal={() => {
            if (isAuthenticated && user && (!user.isApproved || user.status !== 'active')) {
              navigateToAwaitingApproval({ email: user.email, status: user.status });
            } else {
              navigateToPortal();
            }
          }}
          isStaffSignedIn={Boolean(isAuthenticated && user?.isApproved && user?.status === 'active')}
          staffName={user?.name}
        />
      )}

      <StaffAuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handlePostLoginRouting}
        onUnapprovedLogin={handleUnapprovedLogin}
      />
    </>
  );
}

export function App() {
  return (
    <RoleGuardProvider>
      <AppShell />
    </RoleGuardProvider>
  );
}

export default App;
