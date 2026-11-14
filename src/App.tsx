import React, { useEffect, useState, useCallback } from 'react';
import { RoleGuardProvider, useRoleGuard } from './components/RoleGuard';
import { StorefrontView } from './components/lymbo/StorefrontView';
import { StaffAuthModal } from './components/lymbo/StaffAuthModal';
import { AdminPortal } from './components/lymbo/AdminPortal';

function AppShell() {
  const { isAuthenticated, user, isLoading } = useRoleGuard();

  const detectRouteView = () => {
    const p = window.location.pathname.toLowerCase();
    const h = window.location.hash.toLowerCase();
    if (p.startsWith('/admin') || p.startsWith('/staff') || h === '#admin' || h === '#staff') {
      return 'portal' as const;
    }
    return 'store' as const;
  };

  const [view, setView] = useState<'store' | 'portal'>(detectRouteView);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register'>('login');

  const openAuth = useCallback((mode: 'login' | 'register') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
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

  // Handle direct /login, /join-staff, /admin, /staff paths cleanly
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

  // If navigating directly to /admin or /staff while unauthenticated, show login modal immediately
  useEffect(() => {
    if (!isLoading && view === 'portal' && !isAuthenticated) {
      setAuthModalMode('login');
      setAuthModalOpen(true);
    }
  }, [isLoading, view, isAuthenticated]);

  const navigateToPortal = () => {
    setView('portal');
    try {
      window.history.pushState({}, '', '/admin');
    } catch {
      // ignore
    }
  };

  const navigateToStore = () => {
    setView('store');
    try {
      window.history.pushState({}, '', '/');
    } catch {
      // ignore
    }
  };

  return (
    <>
      {view === 'portal' ? (
        <AdminPortal onBackToStore={navigateToStore} onOpenAuth={openAuth} />
      ) : (
        <StorefrontView
          onOpenAuth={openAuth}
          onOpenPortal={navigateToPortal}
          isStaffSignedIn={Boolean(isAuthenticated && user?.isApproved)}
          staffName={user?.name}
        />
      )}

      <StaffAuthModal
        isOpen={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={() => {
          setAuthModalOpen(false);
          navigateToPortal();
        }}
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
