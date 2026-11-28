import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  Check,
  Flame,
  PackageCheck,
  ShieldCheck,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';
import lymboLogoUrl from '../../assets/images/lymbo_logo.svg';

export interface EggGradeOption {
  id: string;
  label: string;
  summary: string;
}

export const EGG_GRADE_PUSH_OPTIONS: EggGradeOption[] = [
  {
    id: 'grade-a-retail-tray',
    label: 'Grade A Farm Egg Tray (30s)',
    summary: 'Standard 55–62g Mombasa household trays',
  },
  {
    id: 'jumbo-lpo-tray',
    label: 'Extra-Large Hotel & School Tray (30s)',
    summary: '63g+ institutional & bakery trays',
  },
  {
    id: 'kienyeji-free-range',
    label: 'Kienyeji Free-Range Egg Tray (30s)',
    summary: 'Deep golden-yolk indigenous batches',
  },
  {
    id: 'bulk-12-tray-crate',
    label: '12-Tray Cushioned Fleet Crate (360s)',
    summary: 'Commercial wholesale van crates',
  },
  {
    id: 'all-eggs',
    label: 'All Egg Grades (Cold-Room Wide)',
    summary: 'Notify on every egg restock & flash sale',
  },
];

export interface LivePushNotificationItem {
  id: number;
  eventType: 'restock' | 'flash_sale';
  productId: string;
  productName: string;
  title: string;
  body: string;
  promoCode?: string | null;
  discountNote?: string | null;
  stockTrays?: number | null;
  triggeredBy?: string | null;
  createdAt: string;
}

export interface PersistedPushSubscription {
  clientToken: string;
  eggGrades: string[];
  alertTypes: ('restock' | 'flash_sale')[];
  permissionState: string;
  isActive: boolean;
  updatedAt?: string;
}

const PUSH_CLIENT_TOKEN_KEY = 'lymbo_push_client_token';

function getOrCreatePushToken(): string {
  try {
    const existing = window.localStorage.getItem(PUSH_CLIENT_TOKEN_KEY);
    if (existing && /^[a-zA-Z0-9_-]{8,96}$/.test(existing)) {
      return existing;
    }
    const randomPart =
      typeof window.crypto?.randomUUID === 'function'
        ? window.crypto.randomUUID().replace(/[^a-zA-Z0-9_-]/g, '')
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
    const nextToken = `lv_${randomPart}`;
    window.localStorage.setItem(PUSH_CLIENT_TOKEN_KEY, nextToken);
    return nextToken;
  } catch {
    return `lv_${Date.now().toString(36)}`;
  }
}

function getBrowserPermissionState(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || typeof window.Notification === 'undefined') {
    return 'unsupported';
  }
  return window.Notification.permission;
}

export function useEggGradePushNotifications(
  onStockOrSaleEvent?: (notif: LivePushNotificationItem) => void,
  onPricingUpdated?: () => void
) {
  const [clientToken] = useState<string>(() =>
    typeof window !== 'undefined' ? getOrCreatePushToken() : 'lv_ssr_placeholder'
  );
  const [permissionState, setPermissionState] = useState<NotificationPermission | 'unsupported'>(() =>
    getBrowserPermissionState()
  );
  const [isActive, setIsActive] = useState(false);
  const [selectedGrades, setSelectedGrades] = useState<string[]>(['grade-a-retail-tray']);
  const [selectedAlertTypes, setSelectedAlertTypes] = useState<('restock' | 'flash_sale')[]>([
    'restock',
    'flash_sale',
  ]);
  const [recentNotifications, setRecentNotifications] = useState<LivePushNotificationItem[]>([]);
  const [liveToasts, setLiveToasts] = useState<LivePushNotificationItem[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const subRef = useRef<{
    isActive: boolean;
    grades: string[];
    types: ('restock' | 'flash_sale')[];
  }>({
    isActive: false,
    grades: ['grade-a-retail-tray'],
    types: ['restock', 'flash_sale'],
  });
  const seenIdsRef = useRef<Set<number>>(new Set());
  const onEventRef = useRef(onStockOrSaleEvent);
  onEventRef.current = onStockOrSaleEvent;
  const onPricingUpdatedRef = useRef(onPricingUpdated);
  onPricingUpdatedRef.current = onPricingUpdated;

  useEffect(() => {
    subRef.current = {
      isActive,
      grades: selectedGrades,
      types: selectedAlertTypes,
    };
  }, [isActive, selectedGrades, selectedAlertTypes]);

  const loadSubscriptionState = useCallback(async () => {
    try {
      const res = await apiFetch<{
        subscription: PersistedPushSubscription | null;
        recentNotifications: LivePushNotificationItem[];
      }>(`/api/public/push-subscriptions?clientToken=${encodeURIComponent(clientToken)}`);
      if (res.subscription) {
        setIsActive(Boolean(res.subscription.isActive));
        if (res.subscription.eggGrades.length > 0) {
          setSelectedGrades(res.subscription.eggGrades);
        }
        if (res.subscription.alertTypes.length > 0) {
          setSelectedAlertTypes(
            res.subscription.alertTypes.filter(
              (t): t is 'restock' | 'flash_sale' => t === 'restock' || t === 'flash_sale'
            )
          );
        }
      }
      if (Array.isArray(res.recentNotifications)) {
        setRecentNotifications(res.recentNotifications);
        res.recentNotifications.forEach((n) => seenIdsRef.current.add(n.id));
      }
    } catch {
      // Quietly handle initial load failure
    }
  }, [clientToken]);

  useEffect(() => {
    void loadSubscriptionState();
  }, [loadSubscriptionState]);

  const matchesSubscription = useCallback((notif: LivePushNotificationItem): boolean => {
    const { isActive: active, grades, types } = subRef.current;
    if (!active) return false;
    if (!types.includes(notif.eventType)) return false;
    if (
      grades.includes('all-eggs') ||
      notif.productId === 'all-eggs' ||
      grades.includes(notif.productId)
    ) {
      return true;
    }
    return false;
  }, []);

  // Live SSE EventSource connection for zero-delay real-time push alerts
  useEffect(() => {
    if (typeof window === 'undefined' || typeof EventSource === 'undefined') return;

    let closed = false;
    const es = new EventSource('/api/public/push-stream');

    const handleConnected = (event: MessageEvent) => {
      if (closed) return;
      try {
        const parsed = JSON.parse(event.data) as { recent?: LivePushNotificationItem[] };
        if (Array.isArray(parsed.recent)) {
          setRecentNotifications(parsed.recent);
          parsed.recent.forEach((n) => seenIdsRef.current.add(n.id));
        }
      } catch {
        // ignore malformed frame
      }
    };

    const handleNotification = (event: MessageEvent) => {
      if (closed) return;
      try {
        const notif = JSON.parse(event.data) as LivePushNotificationItem;
        if (!notif || typeof notif.id !== 'number') return;

        // Idempotent guard against duplicate SSE frames
        if (seenIdsRef.current.has(notif.id)) return;
        seenIdsRef.current.add(notif.id);

        setRecentNotifications((prev) => [notif, ...prev].slice(0, 20));
        onEventRef.current?.(notif);

        if (matchesSubscription(notif)) {
          setLiveToasts((prev) => [notif, ...prev].slice(0, 3));

          if (
            typeof window.Notification !== 'undefined' &&
            window.Notification.permission === 'granted'
          ) {
            try {
              new window.Notification(notif.title, {
                body: notif.body,
                icon: lymboLogoUrl,
                tag: `lymbo-alert-${notif.id}`,
              });
            } catch {
              // Ignore OS notification block inside sandboxed iframe; in-page live toast remains visible
            }
          }
        }
      } catch {
        // ignore malformed notification JSON
      }
    };

    const handlePricingUpdated = () => {
      if (closed) return;
      onPricingUpdatedRef.current?.();
      window.dispatchEvent(new CustomEvent('lymbo:pricing-updated'));
    };

    es.addEventListener('connected', handleConnected as EventListener);
    es.addEventListener('notification', handleNotification as EventListener);
    es.addEventListener('pricing_updated', handlePricingUpdated as EventListener);

    return () => {
      closed = true;
      es.removeEventListener('connected', handleConnected as EventListener);
      es.removeEventListener('notification', handleNotification as EventListener);
      es.removeEventListener('pricing_updated', handlePricingUpdated as EventListener);
      es.close();
    };
  }, [matchesSubscription]);

  const requestBrowserPermissionAndSave = async (
    nextGrades = selectedGrades,
    nextTypes = selectedAlertTypes
  ) => {
    setSaving(true);
    setNotice(null);
    let perm: NotificationPermission | 'unsupported' = getBrowserPermissionState();

    if (typeof window !== 'undefined' && typeof window.Notification !== 'undefined' && perm === 'default') {
      try {
        perm = await window.Notification.requestPermission();
        setPermissionState(perm);
      } catch {
        perm = getBrowserPermissionState();
        setPermissionState(perm);
      }
    } else {
      setPermissionState(perm);
    }

    try {
      const res = await apiFetch<{ subscription: PersistedPushSubscription }>(
        '/api/public/push-subscriptions',
        {
          method: 'POST',
          body: JSON.stringify({
            clientToken,
            eggGrades: nextGrades,
            alertTypes: nextTypes,
            permissionState: perm,
            isActive: true,
          }),
        }
      );
      if (res.subscription) {
        setIsActive(true);
        setSelectedGrades(res.subscription.eggGrades);
        setSelectedAlertTypes(
          res.subscription.alertTypes.filter(
            (t): t is 'restock' | 'flash_sale' => t === 'restock' || t === 'flash_sale'
          )
        );
      }
      setNotice({
        type: 'ok',
        text:
          perm === 'granted'
            ? 'Browser push alerts enabled! You will receive desktop & in-storefront notifications immediately.'
            : 'Live in-browser push stream active! Alerts will appear instantly whenever stock or flash sales drop.',
      });
    } catch (err: any) {
      setNotice({
        type: 'err',
        text: err?.message || 'Unable to save browser push subscription.',
      });
    } finally {
      setSaving(false);
    }
  };

  const pausePushAlerts = async () => {
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch(`/api/public/push-subscriptions/${encodeURIComponent(clientToken)}`, {
        method: 'DELETE',
      });
      setIsActive(false);
      setNotice({
        type: 'ok',
        text: 'Browser push alerts paused for this device.',
      });
    } catch (err: any) {
      setNotice({
        type: 'err',
        text: err?.message || 'Unable to pause push alerts.',
      });
    } finally {
      setSaving(false);
    }
  };

  const dismissToast = (id: number) => {
    setLiveToasts((prev) => prev.filter((t) => t.id !== id));
  };

  return {
    permissionState,
    isActive,
    selectedGrades,
    setSelectedGrades,
    selectedAlertTypes,
    setSelectedAlertTypes,
    recentNotifications,
    liveToasts,
    dismissToast,
    saving,
    notice,
    setNotice,
    requestBrowserPermissionAndSave,
    pausePushAlerts,
  };
}

interface BrowserPushAlertsModalProps {
  isOpen: boolean;
  onClose: () => void;
  permissionState: NotificationPermission | 'unsupported';
  isActive: boolean;
  selectedGrades: string[];
  onChangeGrades: (next: string[]) => void;
  selectedAlertTypes: ('restock' | 'flash_sale')[];
  onChangeAlertTypes: (next: ('restock' | 'flash_sale')[]) => void;
  recentNotifications: LivePushNotificationItem[];
  saving: boolean;
  notice: { type: 'ok' | 'err'; text: string } | null;
  onSaveSubscription: () => Promise<void>;
  onPauseSubscription: () => Promise<void>;
  onActionNotification: (notif: LivePushNotificationItem) => void;
}

export const BrowserPushAlertsModal: React.FC<BrowserPushAlertsModalProps> = ({
  isOpen,
  onClose,
  permissionState,
  isActive,
  selectedGrades,
  onChangeGrades,
  selectedAlertTypes,
  onChangeAlertTypes,
  recentNotifications,
  saving,
  notice,
  onSaveSubscription,
  onPauseSubscription,
  onActionNotification,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const toggleGrade = (gradeId: string) => {
    if (selectedGrades.includes(gradeId)) {
      onChangeGrades(selectedGrades.filter((g) => g !== gradeId));
    } else {
      onChangeGrades([...selectedGrades, gradeId]);
    }
  };

  const toggleType = (kind: 'restock' | 'flash_sale') => {
    if (selectedAlertTypes.includes(kind)) {
      if (selectedAlertTypes.length === 1) return;
      onChangeAlertTypes(selectedAlertTypes.filter((t) => t !== kind));
    } else {
      onChangeAlertTypes([...selectedAlertTypes, kind]);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 backdrop-blur-[2px] p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="browser-push-modal-title"
      data-testid="browser-push-alerts-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white border border-stone-200 rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 border-b border-stone-200 flex items-start justify-between gap-4 bg-[#FAFAF6]">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
              <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Real-Time Mombasa Stock &amp; Flash Sale Alerts</span>
            </div>
            <h2
              id="browser-push-modal-title"
              className="font-display text-xl sm:text-2xl font-bold text-stone-900"
            >
              Browser Push Notification Alerts
            </h2>
            <p className="text-xs text-stone-600">
              Get instant browser notifications the moment our Mombasa cold room restocks your egg grade or launches a flash sale.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Push Alerts modal"
            data-testid="push-modal-close"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-lg border border-stone-300 text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {/* Native Permission & Live Stream Status */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-stone-200 bg-stone-50 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-stone-900 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#145A32] shrink-0" aria-hidden="true" />
                <span>
                  Push Channel:{' '}
                  {isActive ? (
                    <span className="text-emerald-700">Subscribed &amp; Connected Live</span>
                  ) : (
                    <span className="text-stone-600">Not Active Yet</span>
                  )}
                </span>
              </div>
              <div className="text-[11px] text-stone-500">
                Browser Notification Permission:{' '}
                <strong className="font-mono text-stone-700">{permissionState}</strong>
                {permissionState === 'denied' &&
                  ' (Desktop popups blocked by browser; live in-storefront alert cards remain active)'}
              </div>
            </div>

            {isActive && (
              <button
                type="button"
                disabled={saving}
                data-testid="pause-push-alerts-button"
                onClick={() => void onPauseSubscription()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-stone-300 hover:border-rose-300 hover:text-rose-700 bg-white rounded-lg text-xs font-semibold text-stone-700 whitespace-nowrap shrink-0"
              >
                <BellOff className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Pause Alerts</span>
              </button>
            )}
          </div>

          {notice && (
            <div
              data-testid="push-subscription-notice"
              className={`px-4 py-2.5 rounded-xl text-xs font-medium border ${
                notice.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Alert Event Types */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
              1. Alert Types to Receive
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <button
                type="button"
                data-testid="push-type-restock"
                aria-pressed={selectedAlertTypes.includes('restock')}
                onClick={() => toggleType('restock')}
                className={`p-3 rounded-xl border text-left transition-colors flex items-start gap-2.5 ${
                  selectedAlertTypes.includes('restock')
                    ? 'border-[#145A32] bg-emerald-50/70'
                    : 'border-stone-200 hover:border-stone-300'
                }`}
              >
                <PackageCheck
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    selectedAlertTypes.includes('restock') ? 'text-[#145A32]' : 'text-stone-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-stone-900">Restock Alerts</div>
                  <div className="text-[11px] text-stone-600 mt-0.5">
                    Triggered automatically when dispatch logs fresh cold-room arrivals
                  </div>
                </div>
              </button>

              <button
                type="button"
                data-testid="push-type-flash_sale"
                aria-pressed={selectedAlertTypes.includes('flash_sale')}
                onClick={() => toggleType('flash_sale')}
                className={`p-3 rounded-xl border text-left transition-colors flex items-start gap-2.5 ${
                  selectedAlertTypes.includes('flash_sale')
                    ? 'border-[#145A32] bg-emerald-50/70'
                    : 'border-stone-200 hover:border-stone-300'
                }`}
              >
                <Flame
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    selectedAlertTypes.includes('flash_sale') ? 'text-[#D97706]' : 'text-stone-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-stone-900">Flash Sales</div>
                  <div className="text-[11px] text-stone-600 mt-0.5">
                    Instant Mombasa tray discounts and limited batch promo drops
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Specific Egg Grades */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
              2. Egg Grades to Monitor
            </div>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {EGG_GRADE_PUSH_OPTIONS.map((opt) => {
                const checked = selectedGrades.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`push-grade-${opt.id}`}
                    aria-pressed={checked}
                    onClick={() => toggleGrade(opt.id)}
                    className={`p-3 rounded-xl border text-left transition-colors flex items-start justify-between gap-2 ${
                      checked
                        ? 'border-[#145A32] bg-emerald-50/60'
                        : 'border-stone-200 hover:border-stone-300 bg-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-900">{opt.label}</div>
                      <div className="text-[11px] text-stone-500 mt-0.5">{opt.summary}</div>
                    </div>
                    <span
                      className={`w-5 h-5 rounded flex items-center justify-center shrink-0 border ${
                        checked
                          ? 'bg-[#145A32] border-[#145A32] text-white'
                          : 'border-stone-300 bg-white'
                      }`}
                    >
                      {checked && <Check className="w-3 h-3 text-[#F5B700]" aria-hidden="true" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button
              type="button"
              disabled={saving || selectedGrades.length === 0}
              data-testid="save-push-subscription-button"
              onClick={() => void onSaveSubscription()}
              className="min-h-[42px] px-5 py-2.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-bold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <Bell className="w-4 h-4 text-[#F5B700] shrink-0" aria-hidden="true" />
              <span>
                {saving
                  ? 'Activating Push Alerts...'
                  : isActive
                  ? 'Update Push Preferences'
                  : 'Enable Browser Push Alerts'}
              </span>
            </button>
          </div>

          {/* Live Alert Feed History */}
          <div className="border-t border-stone-200 pt-4 space-y-2.5">
            <div className="text-xs font-semibold text-stone-800 uppercase tracking-wider">
              Recent Cold-Room Restocks &amp; Flash Sales
            </div>
            {recentNotifications.length === 0 ? (
              <div className="p-4 rounded-xl bg-stone-50 border border-stone-200 text-xs text-stone-500 text-center">
                No recent flash sales or restock broadcasts yet. Live events will appear here automatically.
              </div>
            ) : (
              <div className="space-y-2">
                {recentNotifications.slice(0, 5).map((n) => (
                  <div
                    key={n.id}
                    data-testid={`push-history-item-${n.id}`}
                    className="p-3 rounded-xl border border-stone-200 bg-[#FAFAF6] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-mono text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            n.eventType === 'flash_sale'
                              ? 'bg-amber-100 text-amber-950'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {n.eventType === 'flash_sale' ? 'Flash Sale' : 'Restock'}
                        </span>
                        <span className="font-bold text-stone-900">{n.title}</span>
                        {n.promoCode && (
                          <span className="font-mono text-[11px] font-semibold text-[#145A32]">
                            Code: {n.promoCode}
                          </span>
                        )}
                      </div>
                      <p className="text-stone-600">{n.body}</p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onActionNotification(n);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-stone-300 hover:border-[#145A32] text-[#145A32] font-semibold rounded-lg whitespace-nowrap shrink-0 self-start sm:self-center"
                    >
                      <span>Order Now</span>
                      <ArrowRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

interface LivePushAlertToastStackProps {
  toasts: LivePushNotificationItem[];
  onDismiss: (id: number) => void;
  onOrderAction: (notif: LivePushNotificationItem) => void;
}

export const LivePushAlertToastStack: React.FC<LivePushAlertToastStackProps> = ({
  toasts,
  onDismiss,
  onOrderAction,
}) => {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      data-testid="live-push-toast-stack"
      className="fixed bottom-20 left-4 sm:bottom-5 sm:left-5 z-50 flex flex-col gap-2.5 max-w-sm w-[calc(100vw-2rem)]"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          data-testid={`live-push-toast-${toast.id}`}
          className="bg-[#112416] text-white border border-emerald-700/80 rounded-2xl p-4 shadow-2xl space-y-2"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 text-[11px] font-mono font-bold uppercase text-[#F5B700]">
              {toast.eventType === 'flash_sale' ? (
                <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <PackageCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>{toast.eventType === 'flash_sale' ? 'Flash Sale Alert' : 'Cold-Room Restock'}</span>
            </div>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => onDismiss(toast.id)}
              className="text-emerald-200 hover:text-white p-0.5 rounded"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="font-display text-sm font-bold text-white leading-snug">
            {toast.title}
          </div>
          <p className="text-xs text-emerald-100/90 leading-relaxed">{toast.body}</p>

          <div className="flex items-center justify-between gap-2 pt-1">
            {toast.promoCode ? (
              <span className="font-mono text-[11px] bg-white/10 border border-white/20 px-2 py-0.5 rounded text-[#F5B700]">
                Promo: {toast.promoCode}
              </span>
            ) : (
              <span className="text-[11px] text-emerald-200">{toast.productName}</span>
            )}
            <button
              type="button"
              onClick={() => {
                onOrderAction(toast);
                onDismiss(toast.id);
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#F5B700] hover:bg-[#E0A800] text-[#112416] text-xs font-bold rounded-lg whitespace-nowrap shrink-0"
            >
              <span>Order Now</span>
              <ArrowRight className="w-3 h-3" aria-hidden="true" />
            </button>
          </div>
        </div>
      ))}
    </div>
  );
};
