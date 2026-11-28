import React, { useState, useEffect, useCallback } from 'react';
import {
  Search,
  Package,
  Truck,
  CheckCircle2,
  Clock,
  AlertCircle,
  MapPin,
  BellRing,
  MessageCircle,
} from 'lucide-react';
import {
  lookupMockOrderTracking,
  SAMPLE_TRACKING_NUMBERS,
  type DispatchStage,
  type MockOrderTrackingRecord,
} from '../../services/mockOrderTracking';
import { apiFetch } from '../../utils/lymboApi';

const DISPATCH_STAGES: {
  key: DispatchStage;
  stepNumber: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'Processing', stepNumber: '01', label: 'Processing', icon: Package },
  { key: 'Dispatched', stepNumber: '02', label: 'Dispatched', icon: Truck },
  { key: 'Delivered', stepNumber: '03', label: 'Delivered', icon: CheckCircle2 },
];

const SMART_STATUS_PREF_KEY = 'lymbo_smart_status_pref';

export interface OrderTrackingSectionProps {
  externalOrderNumber?: string | null;
  customerPhone?: string;
  initialOptIn?: boolean;
  initialStages?: string[];
  isCustomerSignedIn?: boolean;
  onCustomerNotificationsUpdated?: (optIn: boolean, stages: string[], phone: string) => void;
}

export const OrderTrackingSection: React.FC<OrderTrackingSectionProps> = ({
  externalOrderNumber,
  customerPhone,
  initialOptIn,
  initialStages,
  isCustomerSignedIn,
  onCustomerNotificationsUpdated,
}) => {
  const [orderInput, setOrderInput] = useState('SO-2026-002');
  const [loading, setLoading] = useState(false);
  const [hasQueried, setHasQueried] = useState(false);
  const [lastQueriedRef, setLastQueriedRef] = useState('');
  const [result, setResult] = useState<MockOrderTrackingRecord | null>(null);

  // Smart Order Status notification toggle state
  const [smartOptIn, setSmartOptIn] = useState<boolean>(() => {
    if (typeof initialOptIn === 'boolean') return initialOptIn;
    try {
      const saved = localStorage.getItem(SMART_STATUS_PREF_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        return Boolean(parsed.optIn);
      }
    } catch {
      // ignore
    }
    return false;
  });

  const [smartPhone, setSmartPhone] = useState<string>(() => {
    if (customerPhone) return customerPhone;
    try {
      const saved = localStorage.getItem(SMART_STATUS_PREF_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (typeof parsed.phone === 'string') return parsed.phone;
      }
    } catch {
      // ignore
    }
    return '';
  });

  const [smartStages, setSmartStages] = useState<DispatchStage[]>(() => {
    if (Array.isArray(initialStages) && initialStages.length > 0) {
      return initialStages.filter((s): s is DispatchStage =>
        ['Processing', 'Dispatched', 'Delivered'].includes(s)
      );
    }
    try {
      const saved = localStorage.getItem(SMART_STATUS_PREF_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.stages) && parsed.stages.length > 0) {
          return parsed.stages;
        }
      }
    } catch {
      // ignore
    }
    return ['Dispatched', 'Delivered'];
  });

  const [savingSmartStatus, setSavingSmartStatus] = useState(false);
  const [smartStatusMessage, setSmartStatusMessage] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  // Sync Smart Order Status settings when signed-in customer account updates
  useEffect(() => {
    if (typeof initialOptIn === 'boolean') {
      setSmartOptIn(initialOptIn);
    }
    if (Array.isArray(initialStages) && initialStages.length > 0) {
      const valid = initialStages.filter((s): s is DispatchStage =>
        ['Processing', 'Dispatched', 'Delivered'].includes(s)
      );
      if (valid.length > 0) setSmartStages(valid);
    }
  }, [initialOptIn, initialStages]);

  useEffect(() => {
    if (customerPhone && !smartPhone.trim()) {
      setSmartPhone(customerPhone);
    }
  }, [customerPhone, smartPhone]);

  const runTrackingLookup = useCallback(async (rawNumber: string) => {
    const trimmed = rawNumber.trim().toUpperCase();
    if (!trimmed) return;
    setLoading(true);
    setHasQueried(true);
    setLastQueriedRef(trimmed);
    try {
      const matched = await lookupMockOrderTracking(trimmed);
      setResult(matched);
    } finally {
      setLoading(false);
    }
  }, []);

  // Load initial sample dispatch state on mount so users immediately see live stage layout
  useEffect(() => {
    void runTrackingLookup('SO-2026-002');
  }, [runTrackingLookup]);

  // Sync automatically if a customer places a new order in the storefront form
  useEffect(() => {
    if (!externalOrderNumber) return;
    setOrderInput(externalOrderNumber);
    void runTrackingLookup(externalOrderNumber);
  }, [externalOrderNumber, runTrackingLookup]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runTrackingLookup(orderInput);
  };

  const toggleSmartStage = (stage: DispatchStage) => {
    setSmartStatusMessage(null);
    setSmartStages((prev) => {
      if (prev.includes(stage)) {
        if (prev.length === 1) return prev; // Keep at least one dispatch trigger selected
        return prev.filter((s) => s !== stage);
      }
      return [...prev, stage];
    });
  };

  const persistSmartPreferences = async (nextOptIn: boolean) => {
    setSmartStatusMessage(null);
    const cleanedPhone = smartPhone.trim();

    if (nextOptIn && !isCustomerSignedIn && cleanedPhone.replace(/[^0-9]/g, '').length < 9) {
      setSmartStatusMessage({
        type: 'err',
        text: 'Enter your Kenya WhatsApp phone number (+254 7XX XXX XXX) to activate Smart Order Status alerts.',
      });
      return;
    }

    setSavingSmartStatus(true);
    try {
      if (isCustomerSignedIn) {
        const res = await apiFetch<{
          saved: boolean;
          customer: { whatsappOptIn?: boolean; whatsappStages?: string[]; phone?: string };
        }>('/api/customer/notifications', {
          method: 'PUT',
          body: JSON.stringify({
            opt_in: nextOptIn,
            stages: smartStages,
            phone: cleanedPhone || customerPhone || '',
          }),
        });
        const finalStages = res.customer?.whatsappStages || smartStages;
        const finalPhone = res.customer?.phone || cleanedPhone;
        onCustomerNotificationsUpdated?.(nextOptIn, finalStages, finalPhone);
        setSmartStatusMessage({
          type: 'ok',
          text: nextOptIn
            ? `Smart Order Status active for ${finalPhone}. You will receive WhatsApp alerts when orders reach ${finalStages.join(', ')}.`
            : 'Automated WhatsApp status updates paused for your account.',
        });
      } else {
        const targetPhone = cleanedPhone || customerPhone || '';
        if (targetPhone.replace(/[^0-9]/g, '').length >= 9) {
          await apiFetch('/api/public/smart-status-optin', {
            method: 'POST',
            body: JSON.stringify({
              order_number: (lastQueriedRef || orderInput).trim().toUpperCase() || null,
              phone: targetPhone,
              opt_in: nextOptIn,
              stages: smartStages,
            }),
          });
        } else if (nextOptIn) {
          setSmartStatusMessage({
            type: 'err',
            text: 'Enter a valid WhatsApp phone number to save your Smart Order Status alert preference.',
          });
          setSavingSmartStatus(false);
          return;
        }

        try {
          localStorage.setItem(
            SMART_STATUS_PREF_KEY,
            JSON.stringify({ optIn: nextOptIn, phone: targetPhone, stages: smartStages })
          );
        } catch {
          // ignore storage quota errors
        }

        setSmartStatusMessage({
          type: 'ok',
          text: nextOptIn
            ? `Smart WhatsApp alerts enabled for ${targetPhone} (${smartStages.join(', ')}${lastQueriedRef ? ` · Ref ${lastQueriedRef}` : ''}).`
            : 'Smart Order Status WhatsApp alerts turned off.',
        });
      }
    } catch (err: any) {
      setSmartStatusMessage({
        type: 'err',
        text: err?.message || 'Unable to update WhatsApp notification settings',
      });
    } finally {
      setSavingSmartStatus(false);
    }
  };

  const handleToggleSwitch = () => {
    const nextValue = !smartOptIn;
    setSmartOptIn(nextValue);
    setSmartStatusMessage(null);
    if (!nextValue) {
      void persistSmartPreferences(false);
    } else if (smartPhone.replace(/[^0-9]/g, '').length >= 9) {
      void persistSmartPreferences(true);
    }
  };

  const activeStageIndex = result
    ? DISPATCH_STAGES.findIndex((s) => s.key === result.stage)
    : -1;

  return (
    <section
      id="order-tracking"
      aria-label="Order Tracking"
      className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6"
    >
      {/* Header & Input Form */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-stone-200">
        <div className="space-y-1.5 max-w-xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
            <Truck className="w-3.5 h-3.5 shrink-0" />
            <span>Live Mombasa Dispatch Progress</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900">
            Order Tracking
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Enter your order number to check whether your Grade A egg trays are currently{' '}
            <strong className="font-semibold text-stone-900">Processing</strong>,{' '}
            <strong className="font-semibold text-stone-900">Dispatched</strong>, or{' '}
            <strong className="font-semibold text-stone-900">Delivered</strong>.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full lg:w-auto lg:min-w-[440px]"
        >
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              aria-label="Order number for dispatch tracking"
              data-testid="order-tracking-input"
              value={orderInput}
              onChange={(e) => setOrderInput(e.target.value)}
              placeholder="Enter order number (e.g. SO-2026-002 or LV-1002)"
              className="w-full min-h-[44px] pl-10 pr-3.5 py-2.5 text-sm font-mono uppercase bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !orderInput.trim()}
            data-testid="order-tracking-submit"
            className="min-h-[44px] px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F5B700]"
          >
            {loading ? 'Checking...' : 'Check Status'}
          </button>
        </form>
      </div>

      {/* Quick Sample Order Numbers */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
        <span className="font-medium text-stone-600">Sample order numbers:</span>
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-100 rounded-lg">
          {SAMPLE_TRACKING_NUMBERS.map((sampleCode) => {
            const isSelected = lastQueriedRef === sampleCode && result !== null;
            return (
              <button
                key={sampleCode}
                type="button"
                onClick={() => {
                  setOrderInput(sampleCode);
                  void runTrackingLookup(sampleCode);
                }}
                className={`px-2.5 py-1 font-mono text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                  isSelected
                    ? 'bg-white text-[#145A32] shadow-xs'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {sampleCode}
              </button>
            );
          })}
        </div>
      </div>

      {/* Active Result or Empty/Not-Found State */}
      {loading && !result ? (
        <div className="py-8 text-center text-sm text-stone-500">
          Looking up dispatch status for <span className="font-mono font-semibold">{orderInput.toUpperCase()}</span>...
        </div>
      ) : result ? (
        <div
          data-testid="order-tracking-result"
          className="bg-[#FAFAF6] border border-stone-200 rounded-xl p-5 sm:p-6 space-y-6"
        >
          {/* Summary Metadata Row */}
          <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-stone-200">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                <span className="font-mono font-bold text-[#145A32] text-sm tabular-nums">
                  {result.orderNumber}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-medium text-stone-800">{result.customerName}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                  <span>{result.mombasaZone}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{result.trays} trays</span>
              </div>
              <div className="text-xs text-stone-500 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-stone-400" aria-hidden="true" />
                  <span>Updated {result.updatedAt}</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>Driver: {result.driverName}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{result.vehiclePlate}</span>
              </div>
            </div>

            <div className="text-left sm:text-right">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
                Current Dispatch Stage
              </div>
              <div
                data-testid="order-tracking-stage-label"
                className="font-display text-lg font-bold text-[#145A32] flex sm:justify-end items-center gap-1.5 mt-0.5"
              >
                {result.stage === 'Delivered' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
                ) : result.stage === 'Dispatched' ? (
                  <Truck className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
                ) : (
                  <Package className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
                )}
                <span>{result.stage}</span>
              </div>
              <div className="text-xs text-stone-600 mt-0.5">{result.etaText}</div>
            </div>
          </div>

          {/* 3-Step Dispatch Progression (Processing -> Dispatched -> Delivered) */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {DISPATCH_STAGES.map((stageItem, idx) => {
              const Icon = stageItem.icon;
              const isCompleted = idx < activeStageIndex;
              const isActive = idx === activeStageIndex;
              const isReached = idx <= activeStageIndex;

              return (
                <div
                  key={stageItem.key}
                  aria-current={isActive ? 'step' : undefined}
                  className={`pt-4 border-t-2 space-y-1.5 ${
                    isActive
                      ? 'border-[#145A32]'
                      : isCompleted
                      ? 'border-emerald-400'
                      : 'border-stone-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`inline-flex items-center gap-1.5 text-sm font-bold ${
                        isReached ? 'text-[#145A32]' : 'text-stone-400'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>
                        {stageItem.stepNumber}. {stageItem.label}
                      </span>
                    </div>
                    <span
                      className={`font-mono text-[11px] font-semibold ${
                        isActive
                          ? 'text-[#145A32]'
                          : isCompleted
                          ? 'text-emerald-700'
                          : 'text-stone-400'
                      }`}
                    >
                      {isActive ? 'Current' : isCompleted ? 'Done' : 'Pending'}
                    </span>
                  </div>
                  <p className={`text-xs leading-relaxed ${isReached ? 'text-stone-700' : 'text-stone-400'}`}>
                    {result.stageNotes[stageItem.key]}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      ) : hasQueried ? (
        <div
          data-testid="order-tracking-not-found"
          className="p-6 bg-stone-50 border border-stone-200 rounded-xl flex flex-wrap items-center justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="text-sm">
              <div className="font-semibold text-stone-900">
                No order found for <span className="font-mono">{lastQueriedRef}</span>
              </div>
              <p className="text-xs text-stone-600 mt-0.5">
                Check your order confirmation receipt or try one of the sample Mombasa dispatch numbers above (<span className="font-mono">LV-1001</span>, <span className="font-mono">LV-1002</span>, <span className="font-mono">LV-1003</span>, or <span className="font-mono">SO-2026-002</span>).
              </p>
            </div>
          </div>
        </div>
      ) : null}

      {/* Smart Order Status Automated WhatsApp Opt-In */}
      <div
        data-testid="smart-order-status-panel"
        className="pt-5 border-t border-stone-200 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3 max-w-2xl">
            <BellRing className="w-5 h-5 text-[#145A32] shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-bold text-stone-900">
                  Smart Order Status
                </h3>
                <span className="font-mono text-[11px] font-semibold text-[#145A32]">
                  {smartOptIn ? 'WhatsApp Alerts On' : 'Alerts Off'}
                </span>
              </div>
              <p className="text-xs text-stone-600 leading-relaxed">
                Opt in for automated WhatsApp status notifications the moment your Mombasa egg delivery moves into stages like{' '}
                <strong className="font-semibold text-stone-800">Dispatched</strong> or{' '}
                <strong className="font-semibold text-stone-800">Delivered</strong>.
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={smartOptIn}
            aria-label="Enable Smart Order Status WhatsApp updates"
            data-testid="smart-status-toggle"
            disabled={savingSmartStatus}
            onClick={handleToggleSwitch}
            className={`inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 min-h-[42px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
              smartOptIn
                ? 'bg-[#145A32] border-[#145A32] text-white'
                : 'bg-stone-50 border-stone-300 text-stone-800 hover:border-[#145A32]'
            }`}
          >
            <span
              className={`w-8 h-4 rounded-full p-0.5 transition-colors flex items-center ${
                smartOptIn ? 'bg-white/25 justify-end' : 'bg-stone-300 justify-start'
              }`}
              aria-hidden="true"
            >
              <span className="w-3 h-3 rounded-full bg-white shadow-xs" />
            </span>
            <span>{smartOptIn ? 'WhatsApp Alerts Enabled' : 'Enable WhatsApp Updates'}</span>
          </button>
        </div>

        {/* Configuration Bar (shown when opted in or whenever user wants to enter WhatsApp & stages) */}
        <div className="bg-[#FAFAF6] border border-stone-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2">
            <div className="text-xs font-semibold text-stone-700">
              Notify me automatically on WhatsApp when order reaches:
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {DISPATCH_STAGES.map((stage) => {
                const selected = smartStages.includes(stage.key);
                return (
                  <button
                    key={stage.key}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleSmartStage(stage.key)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                      selected
                        ? 'bg-emerald-50 border-[#145A32] text-[#145A32]'
                        : 'bg-white border-stone-300 text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {stage.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end gap-2.5 lg:min-w-[380px]">
            <div className="flex-1">
              <label
                htmlFor="smart-status-phone"
                className="block text-xs font-semibold text-stone-700 mb-1"
              >
                WhatsApp Phone Number
              </label>
              <input
                id="smart-status-phone"
                type="tel"
                data-testid="smart-status-phone"
                value={smartPhone}
                onChange={(e) => setSmartPhone(e.target.value)}
                placeholder="+254 7XX XXX XXX"
                className="w-full min-h-[42px] px-3.5 py-2 text-sm bg-white border border-stone-300 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] focus:border-[#145A32]"
              />
            </div>

            <button
              type="button"
              data-testid="smart-status-save"
              disabled={savingSmartStatus}
              onClick={() => {
                setSmartOptIn(true);
                void persistSmartPreferences(true);
              }}
              className="min-h-[42px] px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#F5B700]" aria-hidden="true" />
              <span>{savingSmartStatus ? 'Saving...' : 'Save Alert Opt-In'}</span>
            </button>
          </div>
        </div>

        {smartStatusMessage && (
          <div
            data-testid="smart-status-feedback"
            className={`px-4 py-3 rounded-xl text-xs font-medium flex items-center gap-2 border ${
              smartStatusMessage.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            {smartStatusMessage.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
            )}
            <span>{smartStatusMessage.text}</span>
          </div>
        )}
      </div>
    </section>
  );
};

