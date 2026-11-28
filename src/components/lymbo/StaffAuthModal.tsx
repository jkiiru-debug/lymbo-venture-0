import React, { useState } from 'react';
import {
  X,
  Lock,
  UserPlus,
  MailCheck,
  Clock,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { apiFetch, setStoredToken } from '../../utils/lymboApi';
import { useRoleGuard } from '../RoleGuard';
import type { StaffUser } from '../RoleGuard';

export interface StaffAuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'register';
  onClose: () => void;
  onAuthenticated: (user: StaffUser | null) => void;
  onUnapprovedLogin?: (info: { email: string; status: string }) => void;
}

const POSITION_OPTIONS = [
  { value: 'sales_officer', label: 'Sales Officer (Orders & Customers)' },
  { value: 'dispatch_officer', label: 'Dispatch Officer (Fleet & Stock)' },
  { value: 'accounts_officer', label: 'Accounts Officer (Invoices, LPOs & M-Pesa)' },
  { value: 'customer_support', label: 'Customer Support (Tickets & Inquiries)' },
  { value: 'manager', label: 'Operations Manager (Multi-Dept Oversight)' },
];

export const StaffAuthModal: React.FC<StaffAuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  onClose,
  onAuthenticated,
  onUnapprovedLogin,
}) => {
  const { refetchUser } = useRoleGuard();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  // Login form state
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBlockedStatus, setLoginBlockedStatus] = useState<string | null>(null);

  // Registration 3-step state
  const [regStep, setRegStep] = useState<'form' | 'verify' | 'awaiting_approval'>('form');
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPosition, setRegPosition] = useState('sales_officer');
  const [regDepartment, setRegDepartment] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [simulatedCode, setSimulatedCode] = useState<string | null>(null);
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  React.useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setLoginError(null);
      setLoginBlockedStatus(null);
      setRegError(null);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError(null);
    setLoginBlockedStatus(null);
    try {
      const res = await apiFetch<{ token: string; user: any }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
        }),
      });
      if (res?.token) {
        setStoredToken(res.token);
      }
      const verifiedUser = await refetchUser();
      window.dispatchEvent(new CustomEvent('lymbo:session-updated'));
      onAuthenticated(verifiedUser || (res?.user as StaffUser) || null);
    } catch (err: any) {
      setLoginError(err?.message || 'Sign in failed');
      if (err?.status === 403 && err?.data?.status) {
        const blockedStatus = String(err.data.status);
        setLoginBlockedStatus(blockedStatus);
        if (onUnapprovedLogin && ['pending_approval', 'pending_verification', 'rejected', 'suspended'].includes(blockedStatus)) {
          onUnapprovedLogin({ email: loginEmail.trim(), status: blockedStatus });
        }
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegLoading(true);
    setRegError(null);
    try {
      const res = await apiFetch<{
        message: string;
        email: string;
        status: string;
        simulatedOutboxCode?: string;
      }>('/api/staff/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: regName.trim(),
          email: regEmail.trim(),
          password: regPassword,
          requested_position: regPosition,
          department: regDepartment.trim() || undefined,
        }),
      });
      setSimulatedCode(res.simulatedOutboxCode || null);
      setRegStep('verify');
    } catch (err: any) {
      setRegError(err?.message || 'Registration failed');
    } finally {
      setRegLoading(false);
    }
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegLoading(true);
    setRegError(null);
    try {
      await apiFetch('/api/staff/verify', {
        method: 'POST',
        body: JSON.stringify({
          email: regEmail.trim(),
          code: verifyCode.trim(),
        }),
      });
      // Strictly transition to Awaiting Administrator Approval (no token issued)
      setRegStep('awaiting_approval');
    } catch (err: any) {
      setRegError(err?.message || 'Verification failed');
    } finally {
      setRegLoading(false);
    }
  };

  const resetRegistration = () => {
    setRegStep('form');
    setRegName('');
    setRegEmail('');
    setRegPassword('');
    setRegDepartment('');
    setVerifyCode('');
    setSimulatedCode(null);
    setRegError(null);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-xs p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="staff-auth-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden my-auto">
        {/* Top Modal Header */}
        <div className="bg-[#145A32] text-white px-6 py-5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 flex items-center justify-center">
              <ShieldCheck className="w-5 h-5 text-[#F5B700]" />
            </div>
            <div>
              <h2 id="staff-auth-title" className="text-lg font-bold tracking-tight">
                Lymbo Ventures Staff Portal
              </h2>
              <p className="text-xs text-emerald-100">
                Role-based enterprise workspace · Mombasa Operations
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-emerald-100 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="grid grid-cols-2 border-b border-slate-200 bg-slate-50">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setLoginError(null);
            }}
            className={`py-3 text-sm font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors ${
              mode === 'login'
                ? 'border-[#145A32] text-[#145A32] bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>Staff Sign In</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setRegError(null);
            }}
            className={`py-3 text-sm font-semibold flex items-center justify-center gap-2 border-b-2 transition-colors ${
              mode === 'register'
                ? 'border-[#145A32] text-[#145A32] bg-white'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            <UserPlus className="w-4 h-4" />
            <span>Join Staff</span>
          </button>
        </div>

        <div className="p-6">
          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              {loginError && (
                <div
                  className={`rounded-xl p-3.5 text-sm flex items-start gap-2.5 border ${
                    loginBlockedStatus === 'pending_approval' || loginBlockedStatus === 'pending_verification'
                      ? 'bg-amber-50 border-amber-300 text-amber-950'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {loginBlockedStatus === 'pending_approval' ? (
                    <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div>
                    <p className="font-semibold">
                      {loginBlockedStatus === 'pending_approval'
                        ? 'Account Awaiting Administrator Approval'
                        : loginBlockedStatus === 'pending_verification'
                        ? 'Email Verification Incomplete'
                        : 'Authentication Denied'}
                    </p>
                    <p className="text-xs mt-0.5 opacity-90">{loginError}</p>
                    {loginBlockedStatus === 'pending_verification' && (
                      <button
                        type="button"
                        onClick={() => {
                          setRegEmail(loginEmail);
                          setMode('register');
                          setRegStep('verify');
                        }}
                        className="mt-2 text-xs font-semibold underline text-amber-900"
                      >
                        Enter 6-digit verification code now
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Work Email Address
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="name@lymbo.local"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Enter your staff password"
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                />
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-2.5 px-4 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <span>{loginLoading ? 'Verifying Credentials...' : 'Sign In to Portal'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="pt-2 border-t border-slate-100 text-xs text-slate-500 flex items-center justify-between gap-2">
                <span>New Lymbo Ventures staff member?</span>
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="font-semibold text-[#145A32] hover:underline"
                >
                  Create Staff Account
                </button>
              </div>
            </form>
          ) : regStep === 'form' ? (
            <form onSubmit={handleRegister} className="space-y-3.5">
              {regError && (
                <div className="rounded-xl p-3 bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{regError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={regName}
                  onChange={(e) => setRegName(e.target.value)}
                  placeholder="e.g. Fatma Mohamed"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="staff@example.com"
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Requested Position
                </label>
                <select
                  value={regPosition}
                  onChange={(e) => setRegPosition(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                >
                  {POSITION_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Department (Optional)
                  </label>
                  <input
                    type="text"
                    value={regDepartment}
                    onChange={(e) => setRegDepartment(e.target.value)}
                    placeholder="Auto-assigned by role"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password (min 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                  />
                </div>
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-600 leading-relaxed">
                <strong>2-Step Security Onboarding:</strong> You will first verify your email with a 6-digit code,
                after which an Administrator must review and approve your role before portal sign-in is enabled.
              </div>

              <button
                type="submit"
                disabled={regLoading}
                className="w-full py-2.5 px-4 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors flex items-center justify-center gap-2"
              >
                <span>{regLoading ? 'Submitting Registration...' : 'Register & Send Verification Code'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          ) : regStep === 'verify' ? (
            <form onSubmit={handleVerifyEmail} className="space-y-4">
              <div className="flex items-start gap-3 bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-emerald-950">
                <MailCheck className="w-5 h-5 text-[#145A32] shrink-0 mt-0.5" />
                <div className="text-xs leading-relaxed">
                  <p className="font-bold text-sm">Check Email Outbox for Verification Code</p>
                  <p className="mt-0.5">
                    A 6-digit code was sent for <strong>{regEmail}</strong>.
                  </p>
                  {simulatedCode && (
                    <div className="mt-2 bg-white border border-emerald-300 rounded-lg px-3 py-2 font-mono text-xs flex items-center justify-between gap-2">
                      <span>
                        Outbox Code: <strong className="text-sm tracking-widest">{simulatedCode}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setVerifyCode(simulatedCode)}
                        className="text-[#145A32] font-sans font-semibold hover:underline"
                      >
                        Auto-fill
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {regError && (
                <div className="rounded-xl p-3 bg-rose-50 border border-rose-200 text-rose-900 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span>{regError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Account Email
                </label>
                <input
                  type="email"
                  required
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-slate-50"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  6-Digit Verification Code
                </label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  placeholder="000000"
                  className="w-full px-3.5 py-2.5 text-center font-mono text-lg tracking-[0.35em] border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#145A32]/25 focus:border-[#145A32]"
                />
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={resetRegistration}
                  className="px-4 py-2.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
                >
                  Start Over
                </button>
                <button
                  type="submit"
                  disabled={regLoading}
                  className="flex-1 py-2.5 px-4 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors"
                >
                  {regLoading ? 'Verifying...' : 'Verify Email'}
                </button>
              </div>
            </form>
          ) : (
            <div className="text-center py-4 space-y-4">
              <div className="w-14 h-14 mx-auto rounded-full bg-amber-100 text-amber-700 flex items-center justify-center">
                <Clock className="w-7 h-7" />
              </div>
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full mb-2">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Email Verified</span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">
                  Account Awaiting Administrator Approval
                </h3>
                <p className="text-sm text-slate-600 mt-1.5 leading-relaxed max-w-sm mx-auto">
                  Your email (<strong>{regEmail}</strong>) is confirmed and your status is now{' '}
                  <code className="font-mono text-xs bg-slate-100 px-1.5 py-0.5 rounded">pending_approval</code>.
                  An Administrator must approve your account and assign your operational role before you can sign in.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    resetRegistration();
                    setLoginEmail(regEmail);
                    setMode('login');
                  }}
                  className="px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors"
                >
                  Go to Staff Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetRegistration();
                    onClose();
                  }}
                  className="px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-lg transition-colors"
                >
                  Return to Storefront
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
