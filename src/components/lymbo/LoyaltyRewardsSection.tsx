import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Gift,
  Lock,
  MessageCircle,
  RotateCcw,
  Share2,
  UserPlus,
} from 'lucide-react';

export interface LoyaltyOrderRow {
  id: number;
  order_number: string;
  order_date: string;
  status: string;
  trays: number;
  total: number;
}

export interface LoyaltyCustomerSummary {
  name: string;
  email: string;
  area: string;
  type: 'retail' | 'institution';
  referralCode?: string;
  referralBonusPoints?: number;
  referredByCode?: string | null;
}

export interface CustomerReferralRow {
  id: number;
  friendName: string;
  friendContact: string;
  friendArea: string;
  status: 'invited' | 'joined' | 'ordered';
  pointsAwarded: number;
  invitedAt: string;
  convertedAt?: string | null;
}

export interface LoyaltyRewardsSectionProps {
  customerAccount: LoyaltyCustomerSummary | null;
  orders: LoyaltyOrderRow[];
  guestTrackedOrders: LoyaltyOrderRow[];
  referralCode?: string;
  referralBonusPoints?: number;
  referrals?: CustomerReferralRow[];
  deliveryAreas?: string[];
  whatsappNo?: string;
  onInviteFriend?: (payload: {
    friend_name: string;
    friend_contact: string;
    friend_area: string;
  }) => Promise<{ referralCode: string; invite: CustomerReferralRow | null }>;
  onOrderMore: () => void;
  onScrollToAccountLogin: () => void;
  onLoadDemoCustomer?: () => void;
}

interface LoyaltyTier {
  name: string;
  minPoints: number;
  nextMilestone: number;
  perk: string;
}

const LOYALTY_TIERS: LoyaltyTier[] = [
  {
    name: 'Coastal Starter',
    minPoints: 0,
    nextMilestone: 250,
    perk: 'Earn 10 pts per tray + 50 bonus pts on every delivered Mombasa order.',
  },
  {
    name: 'Silver Kitchen',
    minPoints: 250,
    nextMilestone: 500,
    perk: 'Free Mombasa Island/Nyali zone delivery voucher every 250 pts.',
  },
  {
    name: 'Gold LPO Partner',
    minPoints: 500,
    nextMilestone: 1000,
    perk: 'Redeem 500 pts for 1 free Grade A 30-egg tray or 5% bulk crate rebate.',
  },
];

const REWARD_MILESTONES = [
  { points: 250, reward: 'Free Zone Delivery (up to KES 250)', detail: 'Valid for Nyali, Island, Tudor & Kisauni' },
  { points: 500, reward: '1 Free Grade A Farm Egg Tray', detail: '30 fresh candled eggs added to next dispatch' },
  { points: 1000, reward: '5% Monthly Empty Tray & Bulk Rebate', detail: 'Priority morning van allocation included' },
];

const DEFAULT_MOMBASA_AREAS = [
  'Nyali',
  'Mombasa Island',
  'Tudor',
  'Kisauni',
  'Bamburi',
  'Kiembeni',
  'Changamwe',
  'Likoni',
  'Shimo La Tewa',
  'Mtwapa',
];

export const LoyaltyRewardsSection: React.FC<LoyaltyRewardsSectionProps> = ({
  customerAccount,
  orders,
  guestTrackedOrders,
  referralCode,
  referralBonusPoints = 0,
  referrals = [],
  deliveryAreas = DEFAULT_MOMBASA_AREAS,
  whatsappNo = '254727811266',
  onInviteFriend,
  onOrderMore,
  onScrollToAccountLogin,
  onLoadDemoCustomer,
}) => {
  const sourceOrders = customerAccount ? orders : guestTrackedOrders;
  const effectiveReferralCode = referralCode || customerAccount?.referralCode || '';
  const effectiveBonusPoints = customerAccount
    ? Math.max(0, Number(referralBonusPoints || customerAccount.referralBonusPoints || 0))
    : 0;

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [friendName, setFriendName] = useState('');
  const [friendContact, setFriendContact] = useState('');
  const [friendArea, setFriendArea] = useState(customerAccount?.area || 'Nyali');
  const [inviting, setInviting] = useState(false);
  const [inviteNotice, setInviteNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const stats = useMemo(() => {
    const qualifying = sourceOrders.filter((o) => String(o.status || '').toLowerCase() !== 'cancelled');
    let totalTrays = 0;
    let deliveredCount = 0;
    let totalSpend = 0;

    const ledger = qualifying.slice(0, 4).map((o) => {
      const trays = Math.max(0, Number(o.trays || 0));
      const deliveredBonus = String(o.status || '').toLowerCase() === 'delivered' ? 50 : 0;
      const pts = trays * 10 + deliveredBonus;
      return {
        id: o.id,
        orderNumber: o.order_number,
        orderDate: o.order_date,
        trays,
        status: o.status,
        pointsEarned: pts,
      };
    });

    for (const o of qualifying) {
      const trays = Math.max(0, Number(o.trays || 0));
      totalTrays += trays;
      totalSpend += Number(o.total || 0);
      if (String(o.status || '').toLowerCase() === 'delivered') {
        deliveredCount += 1;
      }
    }

    const orderPoints = totalTrays * 10 + deliveredCount * 50;
    const totalPoints = orderPoints + effectiveBonusPoints;

    const tier =
      totalPoints >= 500
        ? LOYALTY_TIERS[2]
        : totalPoints >= 250
        ? LOYALTY_TIERS[1]
        : LOYALTY_TIERS[0];

    const progressPct = Math.min(100, Math.round((totalPoints / tier.nextMilestone) * 100));
    const pointsRemaining = Math.max(0, tier.nextMilestone - totalPoints);

    return {
      orderPoints,
      totalPoints,
      totalTrays,
      qualifyingCount: qualifying.length,
      deliveredCount,
      totalSpend,
      tier,
      progressPct,
      pointsRemaining,
      ledger,
    };
  }, [sourceOrders, effectiveBonusPoints]);

  const referralShareUrl = useMemo(() => {
    if (!effectiveReferralCode) return '';
    if (typeof window === 'undefined') {
      return `?ref=${encodeURIComponent(effectiveReferralCode)}#order-history`;
    }
    return `${window.location.origin}/?ref=${encodeURIComponent(effectiveReferralCode)}#order-history`;
  }, [effectiveReferralCode]);

  const referralWhatsappHref = useMemo(() => {
    const code = effectiveReferralCode || 'LYMBO-MOMBASA';
    const text = [
      'Jambo! I order fresh Grade A 30-egg trays from Lymbo Ventures here in Mombasa — fast same-day delivery across Nyali, Island, Tudor & Bamburi.',
      `Use my referral code ${code} when creating your account or placing your first order to unlock +50 welcome loyalty points:`,
      referralShareUrl || `Ask for Lymbo Ventures Mombasa and mention code ${code}`,
    ].join('\n');
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [effectiveReferralCode, referralShareUrl]);

  const handleCopyCode = async () => {
    if (!effectiveReferralCode) return;
    try {
      await navigator.clipboard.writeText(effectiveReferralCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2200);
    } catch {
      // Clipboard fallback quietly ignored
    }
  };

  const handleCopyLink = async () => {
    if (!referralShareUrl) return;
    try {
      await navigator.clipboard.writeText(referralShareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      // Clipboard fallback quietly ignored
    }
  };

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onInviteFriend) return;
    setInviteNotice(null);
    setInviting(true);
    try {
      const res = await onInviteFriend({
        friend_name: friendName.trim(),
        friend_contact: friendContact.trim(),
        friend_area: friendArea,
      });
      setInviteNotice({
        type: 'ok',
        text: `Invite recorded for ${res.invite?.friendName || friendName} in ${res.invite?.friendArea || friendArea}. Share code ${res.referralCode} — you earn +100 pts when they register and +150 pts total when they order!`,
      });
      setFriendName('');
      setFriendContact('');
    } catch (err: any) {
      setInviteNotice({
        type: 'err',
        text: err?.message || 'Unable to log friend invite',
      });
    } finally {
      setInviting(false);
    }
  };

  return (
    <section
      id="loyalty-rewards"
      aria-label="Loyalty Rewards and Refer-a-Friend"
      data-testid="loyalty-rewards-section"
      className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6"
    >
      {/* Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-stone-200">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
            <Award className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Mombasa Repeat Customer &amp; Referral Program</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900">
            Loyalty Rewards &amp; Refer-a-Friend
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Earn <span className="font-mono font-semibold text-stone-900">10 points per egg tray</span>,{' '}
            <span className="font-mono font-semibold text-stone-900">+50 bonus points</span> on completed deliveries, and up to{' '}
            <span className="font-mono font-semibold text-stone-900">+150 points</span> for every friend in Mombasa you invite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!customerAccount && onLoadDemoCustomer && (
            <button
              type="button"
              onClick={onLoadDemoCustomer}
              className="min-h-[40px] px-4 py-2 border border-stone-300 hover:border-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Demo Repeat Client (Fatma)
            </button>
          )}
          {!customerAccount && (
            <button
              type="button"
              onClick={onScrollToAccountLogin}
              className="min-h-[40px] px-4 py-2 border border-stone-300 hover:border-[#145A32] text-stone-800 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Lock className="w-3.5 h-3.5 text-[#145A32]" aria-hidden="true" />
              <span>Sign In to Claim Code</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOrderMore}
            className="min-h-[40px] px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <span>Order Trays (+10 pts/tray)</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Main Content Split: Points Balance & Tier Progress vs Milestones & History */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Active Balance Card */}
        <div className="lg:col-span-5 space-y-5">
          <div className="bg-[#0E3F23] text-white rounded-xl p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-emerald-200 font-semibold">
                  {customerAccount
                    ? `${customerAccount.name} · ${customerAccount.area}`
                    : guestTrackedOrders.length > 0
                    ? 'Tracked Reference Points'
                    : 'Preview Balance'}
                </div>
                <div
                  data-testid="loyalty-points-balance"
                  className="font-mono text-4xl font-bold text-[#F5B700] tabular-nums mt-1"
                >
                  {stats.totalPoints.toLocaleString()} <span className="text-base font-semibold text-white">pts</span>
                </div>
              </div>

              <div className="text-right font-mono text-xs tabular-nums">
                <div className="text-emerald-200">Tier</div>
                <div className="font-bold text-white mt-0.5">{stats.tier.name}</div>
              </div>
            </div>

            {/* Progress Bar toward next reward milestone */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-emerald-100 font-mono tabular-nums">
                <span>Progress to {stats.tier.nextMilestone} pts reward</span>
                <span>{stats.progressPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
                <div
                  className="h-full bg-[#F5B700] transition-all duration-300"
                  style={{ width: `${stats.progressPct}%` }}
                />
              </div>
              <p className="text-xs text-emerald-100/90 leading-relaxed">
                {stats.pointsRemaining > 0
                  ? `${stats.pointsRemaining.toLocaleString()} pts (${Math.ceil(stats.pointsRemaining / 10)} more egg trays or ${Math.ceil(stats.pointsRemaining / 150)} friend referrals) until your next reward milestone.`
                  : 'Reward milestone unlocked — mention your customer email or Order Ref on dispatch.'}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-3 pt-3 border-t border-white/15 text-xs font-mono tabular-nums">
              <div>
                <span className="text-emerald-200 block text-[11px]">Trays Ordered</span>
                <strong className="text-base text-white">{stats.totalTrays}</strong>
              </div>
              <div>
                <span className="text-emerald-200 block text-[11px]">Referral Bonus</span>
                <strong className="text-base text-[#F5B700]" data-testid="loyalty-referral-bonus-pts">
                  +{effectiveBonusPoints} pts
                </strong>
              </div>
              <div>
                <span className="text-emerald-200 block text-[11px]">Delivered Bonus</span>
                <strong className="text-base text-white">+{stats.deliveredCount * 50} pts</strong>
              </div>
            </div>
          </div>

          {/* Refer-a-Friend Code Spotlight Card */}
          <div
            data-testid="refer-a-friend-card"
            className="bg-[#FAFAF6] border border-stone-200 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#145A32]">
                  <Gift className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Refer-a-Friend · Mombasa</span>
                </div>
                <h3 className="font-display text-lg font-bold text-stone-900">
                  Invite Friends &amp; Earn Points
                </h3>
                <p className="text-xs text-stone-600 leading-relaxed">
                  Share your code with neighbors, cafes, or estates in Mombasa. Earn{' '}
                  <strong className="font-mono text-stone-900">+100 pts</strong> on sign-up and{' '}
                  <strong className="font-mono text-stone-900">+150 pts total</strong> on their first egg tray order (friends get +50 welcome pts).
                </p>
              </div>
            </div>

            {customerAccount && effectiveReferralCode ? (
              <div className="space-y-3">
                <div className="p-3.5 bg-white border border-stone-300 rounded-xl flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-stone-500 font-semibold">
                      Your Unique Referral Code
                    </div>
                    <div
                      data-testid="loyalty-referral-code"
                      className="font-mono text-xl font-bold text-[#145A32] tracking-wide mt-0.5 select-all"
                    >
                      {effectiveReferralCode}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      data-testid="copy-referral-code-button"
                      onClick={() => void handleCopyCode()}
                      className="min-h-[36px] px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedCode ? (
                        <Check className="w-3.5 h-3.5 text-[#F5B700]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedCode ? 'Copied Code' : 'Copy Code'}</span>
                    </button>

                    <button
                      type="button"
                      data-testid="copy-referral-link-button"
                      onClick={() => void handleCopyLink()}
                      className="min-h-[36px] px-3 py-1.5 border border-stone-300 hover:border-[#145A32] bg-white text-stone-800 text-xs font-semibold rounded-lg transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      {copiedLink ? (
                        <Check className="w-3.5 h-3.5 text-[#145A32]" aria-hidden="true" />
                      ) : (
                        <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedLink ? 'Link Copied' : 'Copy Link'}</span>
                    </button>
                  </div>
                </div>

                <a
                  href={referralWhatsappHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="whatsapp-referral-share-link"
                  className="w-full min-h-[40px] px-4 py-2 bg-white border border-stone-300 hover:border-[#145A32] text-[#145A32] text-xs font-bold rounded-lg transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Invite Mombasa Contacts via WhatsApp</span>
                </a>
              </div>
            ) : (
              <div className="p-3.5 bg-white border border-stone-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-stone-600">
                  Sign in or create a Mombasa customer account to reveal your personal referral code.
                </span>
                <button
                  type="button"
                  onClick={onScrollToAccountLogin}
                  className="min-h-[36px] px-3.5 py-1.5 bg-[#145A32] hover:bg-[#0E4424] text-white font-semibold rounded-lg whitespace-nowrap shrink-0"
                >
                  Unlock My Code
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Reward Tiers, Friend Invite Tracker & Points Ledger */}
        <div className="lg:col-span-7 space-y-5">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500 mb-3">
              Egg Tray Reward Milestones
            </h3>
            <div className="divide-y divide-stone-200 border border-stone-200 rounded-xl bg-[#FAFAF6]">
              {REWARD_MILESTONES.map((milestone) => {
                const unlocked = stats.totalPoints >= milestone.points;
                return (
                  <div
                    key={milestone.points}
                    className="p-4 flex items-center justify-between gap-4"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <CheckCircle2
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          unlocked ? 'text-[#145A32]' : 'text-stone-300'
                        }`}
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-stone-900">
                          {milestone.reward}
                        </div>
                        <div className="text-xs text-stone-500 mt-0.5">{milestone.detail}</div>
                      </div>
                    </div>

                    <div className="text-right shrink-0 font-mono tabular-nums">
                      <div className="text-xs font-bold text-[#145A32]">
                        {milestone.points.toLocaleString()} pts
                      </div>
                      <div className="text-[11px] text-stone-500">
                        {unlocked ? 'Unlocked' : `${milestone.points - stats.totalPoints} pts away`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Direct Mombasa Referral Form + Activity */}
          {customerAccount && onInviteFriend && (
            <div className="border border-stone-200 rounded-xl p-4 sm:p-5 bg-white space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-700 flex items-center gap-1.5">
                  <UserPlus className="w-3.5 h-3.5 text-[#145A32]" aria-hidden="true" />
                  <span>Invite a Mombasa Friend or Kitchen</span>
                </h3>
                <span className="font-mono text-xs font-semibold text-[#145A32] tabular-nums">
                  {referrals.length} {referrals.length === 1 ? 'invite' : 'invites'} logged
                </span>
              </div>

              {inviteNotice && (
                <div
                  data-testid="referral-invite-notice"
                  className={`p-3 rounded-lg text-xs font-medium border ${
                    inviteNotice.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-950'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  {inviteNotice.text}
                </div>
              )}

              <form onSubmit={handleInviteSubmit} className="grid sm:grid-cols-12 gap-2.5 items-end">
                <div className="sm:col-span-4">
                  <label htmlFor="referral-friend-name" className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Friend / Neighbor Name
                  </label>
                  <input
                    id="referral-friend-name"
                    type="text"
                    required
                    data-testid="referral-friend-name-input"
                    value={friendName}
                    onChange={(e) => setFriendName(e.target.value)}
                    placeholder="e.g. Halima Omar"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
                  />
                </div>

                <div className="sm:col-span-4">
                  <label htmlFor="referral-friend-contact" className="block text-[11px] font-semibold text-stone-600 mb-1">
                    WhatsApp Phone or Email
                  </label>
                  <input
                    id="referral-friend-contact"
                    type="text"
                    required
                    data-testid="referral-friend-contact-input"
                    value={friendContact}
                    onChange={(e) => setFriendContact(e.target.value)}
                    placeholder="+2547... or email"
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="referral-friend-area" className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Mombasa Area
                  </label>
                  <select
                    id="referral-friend-area"
                    data-testid="referral-friend-area-select"
                    value={friendArea}
                    onChange={(e) => setFriendArea(e.target.value)}
                    className="w-full min-h-[38px] px-2 py-1.5 text-xs bg-white border border-stone-300 rounded-lg focus:outline-none focus:border-[#145A32]"
                  >
                    {deliveryAreas.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={inviting}
                    data-testid="referral-invite-submit"
                    className="w-full min-h-[38px] px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white text-xs font-semibold rounded-lg transition-colors whitespace-nowrap"
                  >
                    {inviting ? 'Saving...' : 'Invite'}
                  </button>
                </div>
              </form>

              {referrals.length > 0 && (
                <div
                  data-testid="referral-history-list"
                  className="border border-stone-200 rounded-xl divide-y divide-stone-100 text-xs"
                >
                  {referrals.slice(0, 5).map((refRow) => (
                    <div
                      key={refRow.id}
                      className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-stone-900">{refRow.friendName}</span>
                        <span className="text-stone-400 mx-1.5" aria-hidden="true">·</span>
                        <span className="text-stone-600">{refRow.friendArea}</span>
                        <span className="text-stone-400 mx-1.5" aria-hidden="true">·</span>
                        <span className="font-mono text-[11px] text-stone-500">{refRow.friendContact}</span>
                      </div>

                      <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                        <span
                          className={`text-[11px] font-semibold capitalize ${
                            refRow.status === 'ordered'
                              ? 'text-[#145A32]'
                              : refRow.status === 'joined'
                              ? 'text-amber-700'
                              : 'text-stone-500'
                          }`}
                        >
                          {refRow.status === 'ordered'
                            ? 'First Order Completed'
                            : refRow.status === 'joined'
                            ? 'Account Joined'
                            : 'Invited'}
                        </span>
                        <span className="font-bold text-[#145A32]">
                          {refRow.pointsAwarded > 0 ? `+${refRow.pointsAwarded} pts` : 'Pending'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Points Activity from Purchase History */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-500">
                Points Activity from Purchase History
              </h3>
              {stats.ledger.length > 0 && (
                <button
                  type="button"
                  onClick={onScrollToAccountLogin}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#145A32] hover:underline"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Full History</span>
                </button>
              )}
            </div>

            {stats.ledger.length > 0 ? (
              <div className="border border-stone-200 rounded-xl divide-y divide-stone-100 text-xs">
                {stats.ledger.map((row) => (
                  <div
                    key={row.id}
                    className="px-4 py-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 text-stone-700">
                      <span className="font-mono font-bold text-[#145A32] tabular-nums">
                        {row.orderNumber}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono text-stone-500 tabular-nums">{row.orderDate}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{row.trays} trays</span>
                    </div>
                    <span className="font-mono font-bold text-[#145A32] tabular-nums">
                      +{row.pointsEarned} pts
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-4 bg-[#FAFAF6] border border-stone-200 rounded-xl text-xs text-stone-600">
                Sign in to your Mombasa customer account or place your first egg tray order to start accumulating loyalty and referral points automatically.
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
