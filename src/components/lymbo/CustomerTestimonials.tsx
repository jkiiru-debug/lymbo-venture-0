import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  MapPin,
  Quote,
  Star,
  LayoutGrid,
  GalleryHorizontalEnd,
  ArrowUpRight,
} from 'lucide-react';
import { apiFetch } from '../../utils/lymboApi';

export type TestimonialSegment = 'all' | 'hospitality' | 'schools' | 'retail';

export interface MombasaTestimonial {
  id: string | number;
  name: string;
  role: string;
  organization: string;
  zone: string;
  segment: Exclude<TestimonialSegment, 'all'>;
  weeklyVolume: string;
  rating: number;
  outcomeMetric: string;
  quote: string;
  verifiedSince: string;
  photoUrl?: string | null;
}

export const MOMBASA_TESTIMONIALS: MombasaTestimonial[] = [
  {
    id: 'tm-nyali-coastal-pearl',
    name: 'Fatma Hassan',
    role: 'Procurement Lead',
    organization: 'Coastal Pearl Hotel',
    zone: 'Nyali',
    segment: 'hospitality',
    weeklyVolume: '45 trays / week',
    rating: 5,
    outcomeMetric: 'Breakage cut from 6% to <0.5%',
    quote:
      'Before switching, morning buffet prep suffered from uneven shell grading and late crossings over Nyali Bridge. Lymbo now arrives before 7:30 AM every Monday and Thursday with signed LPO delivery notes and near-zero cracked eggs.',
    verifiedSince: 'Client since 2024',
    photoUrl: null,
  },
  {
    id: 'tm-tudor-academy',
    name: 'David Ochieng',
    role: 'Catering Bursar',
    organization: 'Tudor High Boarding Kitchen',
    zone: 'Tudor',
    segment: 'schools',
    weeklyVolume: '120 trays / week',
    rating: 5,
    outcomeMetric: '4 hrs saved weekly on audit paperwork',
    quote:
      'Feeding 680 boarding students demands predictable tray counts and clean tax invoices for school audits. Pre-counted crates reach Tudor on schedule with instant M-Pesa Paybill reconciliation.',
    verifiedSince: 'Client since 2023',
    photoUrl: null,
  },
  {
    id: 'tm-island-bakery',
    name: 'Amina Said',
    role: 'Head Baker & Owner',
    organization: 'Old Town Swahili Bakery',
    zone: 'Mombasa Island',
    segment: 'retail',
    weeklyVolume: '25 trays / week',
    rating: 5,
    outcomeMetric: '100% same-day cold-room dispatch',
    quote:
      'In coastal humidity, firm yolks make all the difference for sponge cakes and mahamri glazes. Same-day cold-room delivery straight to Mombasa Island keeps every batch uniform in size and weight.',
    verifiedSince: 'Client since 2024',
    photoUrl: null,
  },
  {
    id: 'tm-changamwe-marine',
    name: 'Capt. Samuel Mwangi',
    role: 'Galley Supply Coordinator',
    organization: 'Kilindini Marine Catering',
    zone: 'Changamwe',
    segment: 'hospitality',
    weeklyVolume: '80 trays / week',
    rating: 5,
    outcomeMetric: 'Zero missed berth windows in 14 months',
    quote:
      'Vessel victualling runs on strict port gate deadlines where delays stall crew provisioning. Lymbo shares tracking IDs ahead of arrival and delivers double-cushioned crates cleanly to Changamwe.',
    verifiedSince: 'Client since 2024',
    photoUrl: null,
  },
  {
    id: 'tm-bamburi-bistro',
    name: 'Zainab Omar',
    role: 'Founder',
    organization: 'Bamburi Fresh Bistro & Residence',
    zone: 'Bamburi',
    segment: 'retail',
    weeklyVolume: '18 trays / week',
    rating: 5,
    outcomeMetric: 'Flat KES 250 Bamburi zone delivery',
    quote:
      'Juggling multiple small farms used to leave us short during busy weekend brunches in Bamburi. Reordering directly from our account history takes seconds and every tray passes candling inspection.',
    verifiedSince: 'Client since 2025',
    photoUrl: null,
  },
  {
    id: 'tm-mtwapa-academy',
    name: 'Peter Kimani',
    role: 'School Administrator',
    organization: 'Mtwapa Bridge Academy',
    zone: 'Mtwapa',
    segment: 'schools',
    weeklyVolume: '75 trays / week',
    rating: 5,
    outcomeMetric: '99.4% intact trays across creek transit',
    quote:
      'Consistent deliveries across Mtwapa Creek without rough-road breakage used to be our biggest kitchen bottleneck. Lymbo cushions every stack cleanly within the promised delivery window.',
    verifiedSince: 'Client since 2025',
    photoUrl: null,
  },
];

const SEGMENT_TABS: { id: TestimonialSegment; label: string }[] = [
  { id: 'all', label: 'All Mombasa Clients' },
  { id: 'hospitality', label: 'Hotels & Catering' },
  { id: 'schools', label: 'Schools & LPOs' },
  { id: 'retail', label: 'Bakeries & Homes' },
];

export interface CustomerTestimonialsProps {
  onSelectZone?: (zone: string) => void;
}

export const CustomerTestimonials: React.FC<CustomerTestimonialsProps> = ({ onSelectZone }) => {
  const [testimonials, setTestimonials] = useState<MombasaTestimonial[]>(MOMBASA_TESTIMONIALS);
  const [segment, setSegment] = useState<TestimonialSegment>('all');
  const [viewMode, setViewMode] = useState<'carousel' | 'grid'>('carousel');
  const [carouselIndex, setCarouselIndex] = useState(0);
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Record<string, boolean>>({});

  const loadTestimonials = useCallback(async () => {
    try {
      const res = await apiFetch<{ testimonials: MombasaTestimonial[] }>('/api/public/testimonials');
      if (Array.isArray(res?.testimonials)) {
        setTestimonials(res.testimonials);
      }
    } catch {
      // Keep fallback seed testimonials when offline
    }
  }, []);

  useEffect(() => {
    void loadTestimonials();
  }, [loadTestimonials]);

  const filteredTestimonials = useMemo(() => {
    if (segment === 'all') return testimonials;
    return testimonials.filter((item) => item.segment === segment);
  }, [testimonials, segment]);

  const pageSize = 3;
  const maxStartIndex = Math.max(0, filteredTestimonials.length - pageSize);
  const safeIndex = Math.min(carouselIndex, maxStartIndex);

  const visibleTestimonials = useMemo(() => {
    if (viewMode === 'grid') return filteredTestimonials;
    return filteredTestimonials.slice(safeIndex, safeIndex + pageSize);
  }, [filteredTestimonials, safeIndex, viewMode]);

  const handleSegmentChange = (nextSegment: TestimonialSegment) => {
    setSegment(nextSegment);
    setCarouselIndex(0);
  };

  const handlePrev = () => {
    setCarouselIndex((prev) => (prev <= 0 ? maxStartIndex : prev - 1));
  };

  const handleNext = () => {
    setCarouselIndex((prev) => (prev >= maxStartIndex ? 0 : prev + 1));
  };

  const totalSlides = maxStartIndex + 1;

  return (
    <section
      id="mombasa-testimonials"
      aria-label="Mombasa client testimonials"
      className="bg-white border border-stone-200 rounded-2xl p-6 sm:p-8 shadow-xs space-y-6"
    >
      {/* Header & Interactive Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-5 border-b border-stone-200">
        <div className="space-y-1.5 max-w-2xl">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#145A32] uppercase tracking-wider">
            <MapPin className="w-3.5 h-3.5 shrink-0" />
            <span>Verified Mombasa County Partners</span>
          </div>
          <h2 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 text-balance">
            Trusted by Mombasa Kitchens, Schools &amp; Households
          </h2>
          <p className="text-sm text-stone-600 leading-relaxed">
            Rated <span className="font-mono font-semibold text-stone-900 tabular-nums">4.9 / 5.0</span> across{' '}
            <span className="font-mono font-semibold text-stone-900 tabular-nums">{testimonials.length}</span> verified Mombasa partners and weekly LPO dispatches.
          </p>
        </div>

        {/* View Toggle & Segment Filters */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="tablist"
            aria-label="Filter Mombasa testimonials by client type"
            className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-lg"
          >
            {SEGMENT_TABS.map((tab) => {
              const active = segment === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleSegmentChange(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                    active
                      ? 'bg-white text-[#145A32] shadow-xs'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div
            aria-label="Testimonials layout view"
            className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg"
          >
            <button
              type="button"
              onClick={() => setViewMode('carousel')}
              aria-pressed={viewMode === 'carousel'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                viewMode === 'carousel'
                  ? 'bg-white text-[#145A32] shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <GalleryHorizontalEnd className="w-3.5 h-3.5 shrink-0" />
              <span>Carousel</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-pressed={viewMode === 'grid'}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[34px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                viewMode === 'grid'
                  ? 'bg-white text-[#145A32] shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              <span>All ({filteredTestimonials.length})</span>
            </button>
          </div>
        </div>
      </div>

      {/* Testimonials Viewport (Carousel or Full Grid) */}
      {visibleTestimonials.length === 0 ? (
        <div className="p-8 bg-[#FAFAF6] border border-stone-200 rounded-xl text-center text-sm text-stone-600">
          No client testimonials match this filter yet.
        </div>
      ) : (
        <div
          role="region"
          aria-roledescription={viewMode === 'carousel' ? 'carousel' : undefined}
          aria-live="polite"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch"
        >
          {visibleTestimonials.map((item) => {
            const keyId = String(item.id);
            const showPhoto = Boolean(item.photoUrl) && !brokenPhotoIds[keyId];
            return (
              <article
                key={keyId}
                data-testid={`testimonial-card-${keyId}`}
                className="flex flex-col justify-between bg-[#FAFAF6] border border-stone-200 rounded-xl p-5 sm:p-6 transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div className="space-y-4">
                  {showPhoto && item.photoUrl && (
                    <div className="aspect-[16/9] rounded-lg overflow-hidden border border-stone-200 bg-stone-100">
                      <img
                        src={item.photoUrl}
                        alt={`${item.name} — ${item.organization}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setBrokenPhotoIds((prev) => ({ ...prev, [keyId]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    </div>
                  )}

                  {/* Top Row: Rating & Outcome Metric */}
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-stone-200/80">
                    <div className="flex items-center gap-0.5" aria-label={`${item.rating} out of 5 stars`}>
                      {Array.from({ length: Math.min(5, Math.max(1, Number(item.rating) || 5)) }).map((_, idx) => (
                        <Star
                          key={idx}
                          className="w-3.5 h-3.5 fill-[#F5B700] text-[#F5B700]"
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <span className="font-mono text-[11px] font-semibold text-[#145A32] tabular-nums text-right">
                      {item.outcomeMetric}
                    </span>
                  </div>

                  {/* Quote Copy */}
                  <blockquote className="space-y-2.5">
                    <Quote className="w-4 h-4 text-stone-300" aria-hidden="true" />
                    <p className="text-sm text-stone-700 leading-relaxed">
                      “{item.quote}”
                    </p>
                  </blockquote>
                </div>

                {/* Client Attribution Footer */}
                <footer className="pt-5 mt-5 border-t border-stone-200/80 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display font-bold text-sm text-stone-900">
                      {item.name}
                    </span>
                    <span className="font-mono text-xs font-medium text-stone-600 tabular-nums shrink-0">
                      {item.weeklyVolume}
                    </span>
                  </div>
                  <div className="text-xs text-stone-600">
                    {item.role} · <span className="font-medium text-stone-800">{item.organization}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1 text-xs">
                    <span className="text-stone-500">
                      {item.zone} · {item.verifiedSince}
                    </span>
                    {onSelectZone && (
                      <button
                        type="button"
                        onClick={() => onSelectZone(item.zone)}
                        className="inline-flex items-center gap-1 font-semibold text-[#145A32] hover:text-[#0E4424] hover:underline whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] rounded"
                      >
                        <span>Rate {item.zone}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </footer>
              </article>
            );
          })}
        </div>
      )}

      {/* Carousel Footer Controls */}
      {viewMode === 'carousel' && totalSlides > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-stone-100">
          <div className="flex items-center gap-2 text-xs text-stone-500 font-mono tabular-nums">
            <span>
              Showing {safeIndex + 1}–{Math.min(safeIndex + pageSize, filteredTestimonials.length)} of{' '}
              {filteredTestimonials.length} Mombasa reviews
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-label="Testimonial slide pages">
              {Array.from({ length: totalSlides }).map((_, idx) => {
                const isCurrent = idx === safeIndex;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCarouselIndex(idx)}
                    aria-label={`Go to testimonial slide ${idx + 1}`}
                    aria-current={isCurrent ? 'true' : undefined}
                    className={`h-2 rounded-full transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32] ${
                      isCurrent ? 'w-6 bg-[#145A32]' : 'w-2 bg-stone-300 hover:bg-stone-400'
                    }`}
                  />
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous testimonials"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center border border-stone-300 hover:border-[#145A32] hover:text-[#145A32] text-stone-700 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="Next testimonials"
                className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center border border-stone-300 hover:border-[#145A32] hover:text-[#145A32] text-stone-700 rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#145A32]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

