import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Percent,
  X,
} from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';

export interface PublicSeasonalOffer {
  id: number;
  title: string;
  subtitle: string;
  promoCode: string;
  discountNote: string;
  mombasaScope: string;
  validUntil: string;
  isActive: boolean;
  updatedAt?: string | null;
}

interface SeasonalOffersBannerProps {
  onApplyPromo?: (promoCode: string, offerTitle: string) => void;
}

const DEFAULT_FALLBACK_OFFER: PublicSeasonalOffer = {
  id: 0,
  title: 'Mombasa Monthly Crate & Holiday Offer',
  subtitle:
    'Fresh Grade A 30-egg trays with priority coastal morning dispatch across Nyali, Bamburi, Island & Tudor.',
  promoCode: 'MOMBASA30',
  discountNote: 'KES 30 OFF / tray (10+ trays)',
  mombasaScope: 'All Mombasa County Zones',
  validUntil: 'End of Month',
  isActive: true,
};

export const SeasonalOffersBanner: React.FC<SeasonalOffersBannerProps> = ({
  onApplyPromo,
}) => {
  const [offers, setOffers] = useState<PublicSeasonalOffer[]>([DEFAULT_FALLBACK_OFFER]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{ offers: PublicSeasonalOffer[] }>('/api/public/seasonal-offers')
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.offers) ? res.offers.filter((o) => o.isActive) : [];
        setOffers(list);
        setActiveIndex(0);
      })
      .catch(() => {
        // Keep seeded fallback offer if public feed is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  if (dismissed || offers.length === 0) {
    return null;
  }

  const safeIndex = activeIndex % offers.length;
  const offer = offers[safeIndex];

  return (
    <section
      aria-label="Mombasa Seasonal Offers"
      data-testid="seasonal-offers-banner"
      className="bg-[#112416] text-white border-b border-emerald-900/80"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#F5B700] text-[#112416] flex items-center justify-center shrink-0 mt-0.5 lg:mt-0">
            <Percent className="w-4 h-4 stroke-[2.5]" aria-hidden="true" />
          </div>

          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#F5B700]">
                Seasonal Offer
              </span>
              <h2 className="font-display text-sm sm:text-base font-bold text-white leading-snug">
                {offer.title}
              </h2>
              {offer.discountNote && (
                <span className="font-mono text-xs font-bold text-[#112416] bg-[#F5B700] px-2 py-0.5 rounded">
                  {offer.discountNote}
                </span>
              )}
              {offer.promoCode && (
                <span className="font-mono text-xs text-emerald-100 border border-white/25 bg-white/10 px-2 py-0.5 rounded">
                  Code: <strong className="text-white">{offer.promoCode}</strong>
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-emerald-100/90">
              {offer.subtitle && <span>{offer.subtitle}</span>}
              <span className="inline-flex items-center gap-1 text-emerald-200 font-medium">
                <MapPin className="w-3 h-3 text-[#F5B700] shrink-0" aria-hidden="true" />
                <span>{offer.mombasaScope || 'Mombasa County'}</span>
              </span>
              {offer.validUntil && (
                <span className="font-mono text-[11px] text-emerald-200/90 tabular-nums">
                  Valid: {offer.validUntil}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
          {offers.length > 1 && (
            <div className="inline-flex items-center border border-white/20 rounded-lg overflow-hidden text-xs">
              <button
                type="button"
                aria-label="Previous seasonal offer"
                onClick={() => setActiveIndex((prev) => (prev - 1 + offers.length) % offers.length)}
                className="p-1.5 hover:bg-white/10 text-emerald-100 transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="px-2 font-mono text-[11px] text-emerald-100 tabular-nums">
                {safeIndex + 1}/{offers.length}
              </span>
              <button
                type="button"
                aria-label="Next seasonal offer"
                onClick={() => setActiveIndex((prev) => (prev + 1) % offers.length)}
                className="p-1.5 hover:bg-white/10 text-emerald-100 transition-colors"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {onApplyPromo && (
            <button
              type="button"
              data-testid="seasonal-offer-apply-btn"
              onClick={() => onApplyPromo(offer.promoCode, offer.title)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-[#F5B700] hover:bg-[#E0A800] text-[#112416] text-xs font-bold rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <span>Claim Offer</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            aria-label="Dismiss seasonal offer banner"
            onClick={() => setDismissed(true)}
            className="p-1.5 text-emerald-200 hover:text-white hover:bg-white/10 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </section>
  );
};
