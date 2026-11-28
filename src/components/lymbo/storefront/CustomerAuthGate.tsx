import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  RotateCcw,
  Truck,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import type { DeliveryArea } from './storefrontTypes';

interface CustomerAuthGateProps {
  customerAuthTab: 'login' | 'register';
  setCustomerAuthTab: React.Dispatch<React.SetStateAction<'login' | 'register'>>;
  custAuthError: string | null;
  setCustAuthError: React.Dispatch<React.SetStateAction<string | null>>;
  custAuthLoading: boolean;
  custLoginEmail: string;
  setCustLoginEmail: React.Dispatch<React.SetStateAction<string>>;
  custLoginPassword: string;
  setCustLoginPassword: React.Dispatch<React.SetStateAction<string>>;
  custRegName: string;
  setCustRegName: React.Dispatch<React.SetStateAction<string>>;
  custRegPhone: string;
  setCustRegPhone: React.Dispatch<React.SetStateAction<string>>;
  custRegEmail: string;
  setCustRegEmail: React.Dispatch<React.SetStateAction<string>>;
  custRegPassword: string;
  setCustRegPassword: React.Dispatch<React.SetStateAction<string>>;
  custRegArea: string;
  setCustRegArea: React.Dispatch<React.SetStateAction<string>>;
  custRegType: 'retail' | 'institution';
  setCustRegType: React.Dispatch<React.SetStateAction<'retail' | 'institution'>>;
  custRegAddress: string;
  setCustRegAddress: React.Dispatch<React.SetStateAction<string>>;
  custRegReferralCode: string;
  setCustRegReferralCode: React.Dispatch<React.SetStateAction<string>>;
  deliveryAreas: DeliveryArea[];
  onLogin: (e: React.FormEvent) => void;
  onRegister: (e: React.FormEvent) => void;
  onSwitchToTracker: () => void;
}

export const CustomerAuthGate: React.FC<CustomerAuthGateProps> = ({
  customerAuthTab,
  setCustomerAuthTab,
  custAuthError,
  setCustAuthError,
  custAuthLoading,
  custLoginEmail,
  setCustLoginEmail,
  custLoginPassword,
  setCustLoginPassword,
  custRegName,
  setCustRegName,
  custRegPhone,
  setCustRegPhone,
  custRegEmail,
  setCustRegEmail,
  custRegPassword,
  setCustRegPassword,
  custRegArea,
  setCustRegArea,
  custRegType,
  setCustRegType,
  custRegAddress,
  setCustRegAddress,
  custRegReferralCode,
  setCustRegReferralCode,
  deliveryAreas,
  onLogin,
  onRegister,
  onSwitchToTracker,
}) => (
  <div className="mt-6 grid lg:grid-cols-12 gap-8 items-start">
    {/* Left Column: Customer Account Benefits */}
    <div className="lg:col-span-5 space-y-5">
      <div className="space-y-2">
        <div className="text-xs font-semibold text-[#145A32] uppercase tracking-wider">
          Customer Portal Access
        </div>
        <h3 className="font-display text-xl font-bold text-stone-900">
          Access Your Past Orders &amp; Instant Reorder
        </h3>
        <p className="text-sm text-stone-600 leading-relaxed">
          Sign in with your customer email to review every egg tray order linked to your Mombasa account, monitor live fleet dispatch stages, and reorder previous quantities in one click.
        </p>
      </div>

      <div className="divide-y divide-stone-100 border-t border-b border-stone-200 text-sm">
        <div className="py-3 flex items-start gap-3">
          <CheckCircle2 className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-stone-900">Full Order Archive</span>
            <span className="text-stone-500 block text-xs mt-0.5">
              Automatic history for all orders linked to your phone number and account.
            </span>
          </div>
        </div>
        <div className="py-3 flex items-start gap-3">
          <Truck className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-stone-900">4-Stage Live Dispatch Status</span>
            <span className="text-stone-500 block text-xs mt-0.5">
              See fleet tracking numbers, ETAs, invoice balances, and delivery notes.
            </span>
          </div>
        </div>
        <div className="py-3 flex items-start gap-3">
          <RotateCcw className="w-4 h-4 text-[#145A32] shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-stone-900">One-Click Item Reordering</span>
            <span className="text-stone-500 block text-xs mt-0.5">
              Repeat any previous tray order immediately or adjust quantities before checkout.
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <button
          type="button"
          onClick={() => {
            setCustomerAuthTab('login');
            setCustLoginEmail('fatma@coastal.ke');
            setCustLoginPassword('');
            setCustAuthError(null);
          }}
          className="text-xs font-semibold text-[#145A32] hover:underline whitespace-nowrap shrink-0"
        >
          Prefill Sample Email (fatma@coastal.ke)
        </button>
        <button
          type="button"
          onClick={onSwitchToTracker}
          className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 hover:text-stone-900 whitespace-nowrap shrink-0"
        >
          <span>Track guest order by Ref</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>

    {/* Right Column: Customer Sign In / Create Account Form */}
    <div className="lg:col-span-7 bg-stone-50/70 rounded-2xl p-6 border border-stone-200">
      <div className="flex items-center gap-1 p-1 bg-stone-200/70 rounded-lg mb-5">
        <button
          type="button"
          onClick={() => {
            setCustomerAuthTab('login');
            setCustAuthError(null);
          }}
          className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            customerAuthTab === 'login'
              ? 'bg-white text-[#145A32] shadow-xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          Customer Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setCustomerAuthTab('register');
            setCustAuthError(null);
          }}
          className={`flex-1 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
            customerAuthTab === 'register'
              ? 'bg-white text-[#145A32] shadow-xs'
              : 'text-stone-600 hover:text-stone-900'
          }`}
        >
          Create Customer Account
        </button>
      </div>

      {custAuthError && (
        <div className="mb-4 p-3 bg-rose-50 border border-rose-200 text-rose-900 text-xs rounded-lg flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span>{custAuthError}</span>
        </div>
      )}

      {customerAuthTab === 'login' ? (
        <form onSubmit={onLogin} className="space-y-4">
          <div>
            <label
              htmlFor="customer-login-email"
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Customer Email Address
            </label>
            <input
              id="customer-login-email"
              type="email"
              required
              autoComplete="email"
              value={custLoginEmail}
              onChange={(e) => setCustLoginEmail(e.target.value)}
              placeholder="e.g. fatma@coastal.ke"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
            />
          </div>

          <div>
            <label
              htmlFor="customer-login-password"
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Password
            </label>
            <input
              id="customer-login-password"
              type="password"
              required
              autoComplete="current-password"
              value={custLoginPassword}
              onChange={(e) => setCustLoginPassword(e.target.value)}
              placeholder="Enter your password"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
            />
          </div>

          <button
            type="submit"
            disabled={custAuthLoading}
            className="w-full min-h-[44px] py-2.5 px-5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2"
          >
            <UserCheck className="w-4 h-4" />
            <span>{custAuthLoading ? 'Signing In...' : 'Sign In to View Order History'}</span>
          </button>
        </form>
      ) : (
        <form onSubmit={onRegister} className="space-y-3.5">
          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="customer-reg-name"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Full Name / Institution
              </label>
              <input
                id="customer-reg-name"
                type="text"
                required
                value={custRegName}
                onChange={(e) => setCustRegName(e.target.value)}
                placeholder="e.g. Amina Said"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>
            <div>
              <label
                htmlFor="customer-reg-phone"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Phone Number (links prior orders)
              </label>
              <input
                id="customer-reg-phone"
                type="tel"
                required
                value={custRegPhone}
                onChange={(e) => setCustRegPhone(e.target.value)}
                placeholder="+254 7XX XXX XXX"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3.5">
            <div>
              <label
                htmlFor="customer-reg-email"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Email Address
              </label>
              <input
                id="customer-reg-email"
                type="email"
                required
                value={custRegEmail}
                onChange={(e) => setCustRegEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>
            <div>
              <label
                htmlFor="customer-reg-password"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Password (min 6 chars)
              </label>
              <input
                id="customer-reg-password"
                type="password"
                required
                minLength={6}
                value={custRegPassword}
                onChange={(e) => setCustRegPassword(e.target.value)}
                placeholder="Create a password"
                className="w-full min-h-[44px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-3 gap-3.5">
            <div>
              <label
                htmlFor="customer-reg-area"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Default Mombasa Zone
              </label>
              <select
                id="customer-reg-area"
                value={custRegArea}
                onChange={(e) => setCustRegArea(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              >
                {deliveryAreas.map((z) => (
                  <option key={z.area} value={z.area}>
                    {z.area}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="customer-reg-type"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Account Type
              </label>
              <select
                id="customer-reg-type"
                value={custRegType}
                onChange={(e) =>
                  setCustRegType(e.target.value === 'institution' ? 'institution' : 'retail')
                }
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              >
                <option value="retail">Household / Retail</option>
                <option value="institution">School / Hotel / LPO</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="customer-reg-address"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                Street / Landmark
              </label>
              <input
                id="customer-reg-address"
                type="text"
                value={custRegAddress}
                onChange={(e) => setCustRegAddress(e.target.value)}
                placeholder="Links Road"
                className="w-full min-h-[44px] px-3 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="customer-reg-referral"
              className="block text-xs font-semibold text-stone-700 mb-1"
            >
              Referral Code from Friend (Optional — +50 Welcome Pts)
            </label>
            <input
              id="customer-reg-referral"
              type="text"
              value={custRegReferralCode}
              onChange={(e) => setCustRegReferralCode(e.target.value.toUpperCase())}
              placeholder="e.g. LYMBO-FATMA7"
              className="w-full min-h-[44px] px-3.5 py-2 text-sm font-mono uppercase bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
            />
          </div>

          <button
            type="submit"
            disabled={custAuthLoading}
            className="w-full min-h-[44px] py-2.5 px-5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-2"
          >
            <UserPlus className="w-4 h-4" />
            <span>{custAuthLoading ? 'Creating Account...' : 'Create Account & View Orders'}</span>
          </button>
        </form>
      )}
    </div>
  </div>
);
