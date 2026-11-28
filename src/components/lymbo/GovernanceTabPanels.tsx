import React, { useEffect, useState, useCallback } from 'react';
import {
  Camera,
  CheckCircle2,
  Database,
  Download,
  FileSearch,
  ImageOff,
  KeyRound,
  Mail,
  MessageSquare,
  Percent,
  RefreshCw,
  ShieldCheck,
  Star,
  Tag,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import { apiFetch, getStoredToken } from '../../utils/lymboApi';
import { useRoleGuard } from '../RoleGuard';

const ROLE_CHOICES = [
  'sales_officer',
  'dispatch_officer',
  'accounts_officer',
  'customer_support',
  'manager',
];

const MOMBASA_ZONES = [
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

interface AdminTestimonial {
  id: number;
  name: string;
  role: string;
  organization: string;
  zone: string;
  segment: 'hospitality' | 'schools' | 'retail';
  weeklyVolume: string;
  rating: number;
  outcomeMetric: string;
  quote: string;
  verifiedSince: string;
  photoUrl?: string | null;
  createdBy?: string | null;
  createdAt?: string | null;
}

// ============================================================================
// TESTIMONIALS & PHOTO MANAGEMENT PANEL
// ============================================================================
export const TestimonialsManagerPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canEdit = hasPermissionString('support:edit');

  const [testimonials, setTestimonials] = useState<AdminTestimonial[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Add testimonial form fields
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [organization, setOrganization] = useState('');
  const [zone, setZone] = useState('Nyali');
  const [segment, setSegment] = useState<'hospitality' | 'schools' | 'retail'>('hospitality');
  const [weeklyVolume, setWeeklyVolume] = useState('30 trays / week');
  const [rating, setRating] = useState(5);
  const [outcomeMetric, setOutcomeMetric] = useState('Same-day Mombasa morning delivery');
  const [quote, setQuote] = useState('');
  const [photoInput, setPhotoInput] = useState('');

  const loadTestimonials = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ testimonials: AdminTestimonial[] }>('/api/admin/testimonials');
      setTestimonials(res.testimonials || []);
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to load testimonials' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTestimonials();
  }, [loadTestimonials]);

  const handlePhotoFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setNotice(null);

    if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.type)) {
      setNotice({
        type: 'err',
        text: 'Only PNG, JPEG, WEBP, or GIF client photos are accepted.',
      });
      e.target.value = '';
      return;
    }

    if (file.size > 1_500_000) {
      setNotice({
        type: 'err',
        text: 'Selected photo exceeds 1.5 MB. Choose a smaller image file.',
      });
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoInput(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCreateTestimonial = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/api/admin/testimonials', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          role: role.trim(),
          organization: organization.trim(),
          zone,
          segment,
          weeklyVolume: weeklyVolume.trim(),
          rating,
          outcomeMetric: outcomeMetric.trim(),
          quote: quote.trim(),
          photoUrl: photoInput.trim() || null,
        }),
      });
      setName('');
      setRole('');
      setOrganization('');
      setQuote('');
      setPhotoInput('');
      setNotice({ type: 'ok', text: 'Testimonial published to the public Mombasa storefront.' });
      await loadTestimonials();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to add testimonial' });
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePhoto = async (item: AdminTestimonial) => {
    if (!canEdit) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/testimonials/${item.id}/photo`, {
        method: 'DELETE',
      });
      setNotice({ type: 'ok', text: `Removed photo from ${item.name}'s testimonial.` });
      await loadTestimonials();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to remove photo' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteTestimonial = async (item: AdminTestimonial) => {
    if (!canEdit) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/testimonials/${item.id}`, {
        method: 'DELETE',
      });
      setNotice({ type: 'ok', text: `Deleted testimonial from ${item.name} (${item.organization}).` });
      await loadTestimonials();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to delete testimonial' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5" data-testid="admin-testimonials-manager">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            Mombasa Client Testimonials &amp; Photos
          </h3>
          <p className="text-xs text-slate-500">
            Publish verified client feedback and delivery photos to the storefront, or remove photos and entries anytime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTestimonials()}
          className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {canEdit && (
        <form
          onSubmit={handleCreateTestimonial}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
          data-testid="admin-add-testimonial-form"
        >
          <div className="font-bold text-sm text-slate-900">Add Mombasa Testimonial &amp; Optional Photo</div>

          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Client Full Name (e.g. Hassan Bakari)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="Role / Title (e.g. Executive Chef)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              value={organization}
              onChange={(e) => setOrganization(e.target.value)}
              placeholder="Organization (e.g. Nyali Reef Grill)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid sm:grid-cols-4 gap-3">
            <select
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {MOMBASA_ZONES.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>

            <select
              value={segment}
              onChange={(e) => setSegment(e.target.value as 'hospitality' | 'schools' | 'retail')}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              <option value="hospitality">Hotels &amp; Catering</option>
              <option value="schools">Schools &amp; LPOs</option>
              <option value="retail">Bakeries &amp; Homes</option>
            </select>

            <input
              type="text"
              value={weeklyVolume}
              onChange={(e) => setWeeklyVolume(e.target.value)}
              placeholder="Weekly Volume (e.g. 40 trays / week)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />

            <select
              value={rating}
              onChange={(e) => setRating(Number(e.target.value))}
              className="px-3 py-2 border border-slate-300 rounded-lg bg-white"
            >
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {n} / 5 Stars
                </option>
              ))}
            </select>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={outcomeMetric}
              onChange={(e) => setOutcomeMetric(e.target.value)}
              placeholder="Outcome Highlight (e.g. 0% transit breakage)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="url"
                value={photoInput.startsWith('data:') ? '' : photoInput}
                onChange={(e) => setPhotoInput(e.target.value)}
                placeholder="Photo URL (https://...) or upload file"
                className="flex-1 min-w-[160px] px-3 py-2 border border-slate-300 rounded-lg"
              />
              <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer font-semibold text-slate-700 whitespace-nowrap shrink-0">
                <Camera className="w-3.5 h-3.5 text-[#145A32]" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handlePhotoFileChange}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {photoInput && (
            <div className="flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
              <img
                src={photoInput}
                alt="Testimonial photo preview"
                className="w-16 h-12 object-cover rounded border border-slate-200"
              />
              <div className="flex-1 text-[11px] text-slate-600 truncate">
                {photoInput.startsWith('data:') ? 'Uploaded image ready for submission' : photoInput}
              </div>
              <button
                type="button"
                onClick={() => setPhotoInput('')}
                className="px-2.5 py-1 border border-slate-300 rounded text-[11px] font-semibold text-slate-700 hover:bg-white"
              >
                Clear Photo
              </button>
            </div>
          )}

          <textarea
            required
            rows={2}
            value={quote}
            onChange={(e) => setQuote(e.target.value)}
            placeholder="Client testimonial quote about Mombasa freshness, delivery punctuality, or grading..."
            className="w-full p-3 border border-slate-300 rounded-lg"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              data-testid="admin-submit-testimonial"
              className="px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white font-semibold rounded-lg"
            >
              {saving ? 'Publishing...' : 'Publish Testimonial'}
            </button>
          </div>
        </form>
      )}

      {/* Existing Testimonials List */}
      <div className="grid md:grid-cols-2 gap-4">
        {testimonials.map((item) => (
          <div
            key={item.id}
            data-testid={`admin-testimonial-${item.id}`}
            className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 text-xs"
          >
            <div className="space-y-2.5">
              {item.photoUrl ? (
                <div className="aspect-[16/9] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                  <img
                    src={item.photoUrl}
                    alt={`${item.name} — ${item.organization}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              ) : (
                <div className="py-3 px-3 bg-slate-50 border border-dashed border-slate-200 rounded-lg text-[11px] text-slate-500">
                  No photo attached to this testimonial
                </div>
              )}

              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-slate-900 text-sm">{item.name}</div>
                  <div className="text-slate-600">
                    {item.role} · {item.organization} ({item.zone})
                  </div>
                </div>
                <div className="flex items-center gap-0.5 shrink-0">
                  {Array.from({ length: item.rating }).map((_, idx) => (
                    <Star key={idx} className="w-3 h-3 fill-[#F5B700] text-[#F5B700]" />
                  ))}
                </div>
              </div>

              <p className="text-slate-700 leading-relaxed">“{item.quote}”</p>
            </div>

            {canEdit && (
              <div className="pt-2.5 border-t border-slate-100 flex items-center justify-end gap-2">
                {item.photoUrl && (
                  <button
                    type="button"
                    disabled={busyId === item.id}
                    data-testid={`admin-remove-photo-${item.id}`}
                    onClick={() => void handleRemovePhoto(item)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-amber-300 text-amber-900 hover:bg-amber-50 rounded-lg font-semibold"
                  >
                    <ImageOff className="w-3.5 h-3.5" />
                    <span>Remove Photo</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={busyId === item.id}
                  data-testid={`admin-delete-testimonial-${item.id}`}
                  onClick={() => void handleDeleteTestimonial(item)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg font-semibold"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        ))}
        {!loading && testimonials.length === 0 && (
          <div className="md:col-span-2 bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No client testimonials remaining. Add a new testimonial above to feature it on the storefront.
          </div>
        )}
      </div>
    </div>
  );
};

interface AdminSeasonalOffer {
  id: number;
  title: string;
  subtitle: string;
  promoCode: string;
  discountNote: string;
  mombasaScope: string;
  validUntil: string;
  isActive: boolean;
  updatedBy?: string | null;
  updatedAt?: string | null;
}

// ============================================================================
// SEASONAL OFFERS & PROMOTIONS MANAGER PANEL
// ============================================================================
export const SeasonalOffersManagerPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canEdit = hasPermissionString('support:edit');

  const [offers, setOffers] = useState<AdminSeasonalOffer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [title, setTitle] = useState('');
  const [discountNote, setDiscountNote] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [mombasaScope, setMombasaScope] = useState('All Mombasa County Zones');
  const [validUntil, setValidUntil] = useState('End of Month');
  const [subtitle, setSubtitle] = useState('');
  const [isActive, setIsActive] = useState(true);

  const loadOffers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ offers: AdminSeasonalOffer[] }>('/api/admin/seasonal-offers');
      setOffers(res.offers || []);
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to load seasonal offers' });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  const handleCreateOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/api/admin/seasonal-offers', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          discountNote: discountNote.trim(),
          promoCode: promoCode.trim().toUpperCase(),
          mombasaScope: mombasaScope.trim(),
          validUntil: validUntil.trim(),
          subtitle: subtitle.trim(),
          isActive,
        }),
      });
      setTitle('');
      setDiscountNote('');
      setPromoCode('');
      setSubtitle('');
      setIsActive(true);
      setNotice({ type: 'ok', text: 'Seasonal offer saved and synced to the Mombasa storefront banner.' });
      await loadOffers();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to create seasonal offer' });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: AdminSeasonalOffer) => {
    if (!canEdit) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/seasonal-offers/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: !item.isActive }),
      });
      setNotice({
        type: 'ok',
        text: `${item.title} is now ${!item.isActive ? 'live on the storefront' : 'paused'}.`,
      });
      await loadOffers();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to update offer status' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteOffer = async (item: AdminSeasonalOffer) => {
    if (!canEdit) return;
    setBusyId(item.id);
    setNotice(null);
    try {
      await apiFetch(`/api/admin/seasonal-offers/${item.id}`, {
        method: 'DELETE',
      });
      setNotice({ type: 'ok', text: `Deleted offer "${item.title}".` });
      await loadOffers();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Unable to delete offer' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5" data-testid="admin-seasonal-offers-manager">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-lg font-bold text-slate-900">
            Mombasa Seasonal Offers &amp; Festive Promotions
          </h3>
          <p className="text-xs text-slate-500">
            Publish monthly discounts, coastal festive crates, or bulk tray promo codes to the top storefront banner.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOffers()}
          className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded-lg text-xs font-medium flex items-center justify-between border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {canEdit && (
        <form
          onSubmit={handleCreateOffer}
          className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs"
          data-testid="admin-add-offer-form"
        >
          <div className="font-bold text-sm text-slate-900 flex items-center gap-2">
            <Tag className="w-4 h-4 text-[#145A32]" />
            <span>Create Mombasa Seasonal Promotion</span>
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Offer Headline (e.g. Jamhuri Week Mombasa Crate Deal)"
              className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={discountNote}
              onChange={(e) => setDiscountNote(e.target.value)}
              placeholder="Discount (e.g. KES 40 OFF / tray)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <div className="grid sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              placeholder="Promo Code (e.g. NYALI40)"
              className="px-3 py-2 border border-slate-300 rounded-lg font-mono uppercase"
            />
            <input
              type="text"
              value={mombasaScope}
              onChange={(e) => setMombasaScope(e.target.value)}
              placeholder="Coverage (e.g. All Mombasa Zones)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              placeholder="Validity (e.g. Until Dec 31)"
              className="px-3 py-2 border border-slate-300 rounded-lg"
            />
          </div>

          <textarea
            rows={2}
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="Promotion description for Mombasa households, hotels & caterers..."
            className="w-full p-3 border border-slate-300 rounded-lg"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 accent-[#145A32]"
              />
              <span>Publish immediately on storefront banner</span>
            </label>

            <button
              type="submit"
              disabled={saving}
              data-testid="admin-submit-offer"
              className="px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] disabled:opacity-60 text-white font-semibold rounded-lg"
            >
              {saving ? 'Saving...' : 'Save Seasonal Offer'}
            </button>
          </div>
        </form>
      )}

      <div className="space-y-3">
        {offers.map((offer) => (
          <div
            key={offer.id}
            data-testid={`admin-offer-${offer.id}`}
            className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-sm text-slate-900">{offer.title}</span>
                {offer.discountNote && (
                  <span className="font-mono font-bold px-2 py-0.5 bg-amber-100 text-amber-950 rounded">
                    {offer.discountNote}
                  </span>
                )}
                {offer.promoCode && (
                  <span className="font-mono px-2 py-0.5 bg-slate-100 border border-slate-200 text-slate-800 rounded">
                    {offer.promoCode}
                  </span>
                )}
                <span
                  className={`font-mono font-semibold px-2 py-0.5 rounded ${
                    offer.isActive
                      ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                      : 'bg-slate-100 text-slate-500 border border-slate-200'
                  }`}
                >
                  {offer.isActive ? 'LIVE' : 'PAUSED'}
                </span>
              </div>
              {offer.subtitle && <p className="text-slate-600">{offer.subtitle}</p>}
              <div className="text-[11px] text-slate-500">
                {offer.mombasaScope} · Valid: {offer.validUntil}
                {offer.updatedBy ? ` · Updated by ${offer.updatedBy}` : ''}
              </div>
            </div>

            {canEdit && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={busyId === offer.id}
                  data-testid={`admin-toggle-offer-${offer.id}`}
                  onClick={() => void handleToggleActive(offer)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-semibold border whitespace-nowrap shrink-0 ${
                    offer.isActive
                      ? 'border-amber-300 text-amber-900 hover:bg-amber-50'
                      : 'border-emerald-300 text-emerald-800 hover:bg-emerald-50'
                  }`}
                >
                  <Percent className="w-3.5 h-3.5" />
                  <span>{offer.isActive ? 'Pause Banner' : 'Activate'}</span>
                </button>
                <button
                  type="button"
                  disabled={busyId === offer.id}
                  data-testid={`admin-delete-offer-${offer.id}`}
                  onClick={() => void handleDeleteOffer(offer)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg font-semibold whitespace-nowrap shrink-0"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            )}
          </div>
        ))}
        {!loading && offers.length === 0 && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No seasonal promotions configured. Create one above to display a banner on the Mombasa storefront.
          </div>
        )}
      </div>
    </div>
  );
};

// ============================================================================
// SUPPORT TICKETS, TESTIMONIALS & SEASONAL OFFERS GOVERNANCE PANEL
// ============================================================================
export const SupportTabPanel: React.FC<{
  initialSubTab?: 'tickets' | 'testimonials' | 'offers';
}> = ({
  initialSubTab = 'tickets',
}) => {
  const { hasPermissionString } = useRoleGuard();
  const canCreate = hasPermissionString('support:create');
  const canEdit = hasPermissionString('support:edit');
  const canResolve = hasPermissionString('support:resolve');

  const [subTab, setSubTab] = useState<'tickets' | 'testimonials' | 'offers'>(initialSubTab);
  const [tickets, setTickets] = useState<any[]>([]);
  const [subject, setSubject] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [priority, setPriority] = useState('Medium');
  const [notice, setNotice] = useState<string | null>(null);

  const loadTickets = useCallback(async () => {
    const list = await apiFetch('/api/tickets');
    setTickets(list);
  }, []);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/tickets', {
      method: 'POST',
      body: JSON.stringify({ customer_name: customerName, subject, priority }),
    });
    setCustomerName('');
    setSubject('');
    setNotice('Support ticket logged.');
    await loadTickets();
  };

  const handleStatusChange = async (id: number, status: string) => {
    try {
      await apiFetch(`/api/tickets/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      await loadTickets();
    } catch (err: any) {
      setNotice(err?.message || 'Permission denied');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">
            Customer Support, Reviews &amp; Seasonal Offers
          </h2>
          <p className="text-xs text-slate-500">
            Track inquiries (SUP-xxxx), curate Mombasa client testimonials, and publish storefront promotions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('tickets')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'tickets'
                ? 'bg-white text-[#145A32] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Support Tickets
          </button>
          <button
            type="button"
            onClick={() => setSubTab('testimonials')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'testimonials'
                ? 'bg-white text-[#145A32] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Testimonials &amp; Photos
          </button>
          <button
            type="button"
            onClick={() => setSubTab('offers')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              subTab === 'offers'
                ? 'bg-white text-[#145A32] shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Seasonal Offers
          </button>
        </div>
      </div>

      {subTab === 'testimonials' ? (
        <TestimonialsManagerPanel />
      ) : subTab === 'offers' ? (
        <SeasonalOffersManagerPanel />
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={loadTickets}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh Tickets</span>
            </button>
          </div>

          {notice && (
            <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg text-xs">
              {notice}
            </div>
          )}

          {canCreate && (
            <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-4 gap-3 text-xs">
              <input
                type="text"
                required
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                placeholder="Customer Name"
                className="px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                type="text"
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Ticket Subject / Issue"
                className="sm:col-span-2 px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="flex gap-2">
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="px-2.5 py-2 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
                <button type="submit" className="px-3.5 py-2 bg-[#145A32] text-white font-semibold rounded-lg">
                  Create
                </button>
              </div>
            </form>
          )}

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                  <th className="py-2.5 px-3">Ticket #</th>
                  <th className="py-2.5 px-3">Customer</th>
                  <th className="py-2.5 px-3">Subject &amp; Guidance</th>
                  <th className="py-2.5 px-3">Priority</th>
                  <th className="py-2.5 px-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tickets.map((t) => (
                  <tr key={t.id}>
                    <td className="py-3 px-3 font-mono font-bold">{t.ticket_number}</td>
                    <td className="py-3 px-3 font-semibold">{t.customer_name || 'Walk-in'}</td>
                    <td className="py-3 px-3">
                      <div className="font-medium text-slate-900">{t.subject}</div>
                      {t.ai_suggested_resolution && (
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1">
                          <MessageSquare className="w-3 h-3 text-[#145A32]" />
                          <span>{t.ai_suggested_resolution}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-3 font-semibold">{t.priority}</td>
                    <td className="py-3 px-3">
                      {canEdit ? (
                        <select
                          value={t.status}
                          onChange={(e) => handleStatusChange(t.id, e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded bg-white text-xs"
                        >
                          <option value="Open">Open</option>
                          <option value="In Progress">In Progress</option>
                          <option value="Resolved" disabled={!canResolve}>
                            Resolved {!canResolve ? '(Locked)' : ''}
                          </option>
                        </select>
                      ) : (
                        <span>{t.status}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// STAFF APPROVALS & GOVERNANCE PANEL
// ============================================================================
export const StaffTabPanel: React.FC = () => {
  const { user: currentUser, hasPermissionString } = useRoleGuard();
  const canApprove = hasPermissionString('staff:approve');
  const canEdit = hasPermissionString('staff:edit');

  const [staffList, setStaffList] = useState<any[]>([]);
  const [roleSelections, setRoleSelections] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ id: number; name: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Direct provisioning modal
  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [provName, setProvName] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provRole, setProvRole] = useState('sales_officer');
  const [provPassword, setProvPassword] = useState('');

  // Reset password modal
  const [resetPwTarget, setResetPwTarget] = useState<{ id: number; name: string } | null>(null);
  const [resetPwVal, setResetPwVal] = useState('');

  const loadStaff = useCallback(async () => {
    const list = await apiFetch<any[]>('/api/staff');
    setStaffList(list);
    const defaults: Record<number, string> = {};
    list.forEach((s) => {
      defaults[s.id] = s.requested_position && s.requested_position !== 'unassigned' ? s.requested_position : 'sales_officer';
    });
    setRoleSelections(defaults);
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  const handleApprove = async (staffMember: any) => {
    const assignedRole = roleSelections[staffMember.id] || staffMember.requested_position || 'sales_officer';
    try {
      await apiFetch(`/api/admin/staff/${staffMember.id}/approve`, {
        method: 'POST',
        body: JSON.stringify({ role: assignedRole }),
      });
      setNotice({
        type: 'ok',
        text: `Approved ${staffMember.full_name} as ${assignedRole}. Confirmation queued in email_outbox.`,
      });
      await loadStaff();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Approval failed' });
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      await apiFetch(`/api/admin/staff/${rejectTarget.id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      setNotice({ type: 'ok', text: `Rejected application for ${rejectTarget.name}.` });
      setRejectTarget(null);
      setRejectReason('');
      await loadStaff();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Rejection failed' });
    }
  };

  const handleRoleUpdate = async (sid: number, role: string) => {
    try {
      await apiFetch(`/api/staff/${sid}/role`, {
        method: 'PUT',
        body: JSON.stringify({ role }),
      });
      setNotice({ type: 'ok', text: 'Updated staff role.' });
      await loadStaff();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Cannot change role' });
    }
  };

  const handleStatusToggle = async (sid: number, nextStatus: 'active' | 'suspended') => {
    try {
      await apiFetch(`/api/staff/${sid}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      setNotice({ type: 'ok', text: `Account status changed to ${nextStatus}.` });
      await loadStaff();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Cannot change status' });
    }
  };

  const handleProvisionStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/staff', {
        method: 'POST',
        body: JSON.stringify({
          full_name: provName.trim(),
          email: provEmail.trim(),
          role: provRole,
          password: provPassword,
        }),
      });
      setNotice({ type: 'ok', text: `Provisioned active ${provRole} account for ${provName.trim()}.` });
      setShowProvisionModal(false);
      setProvName('');
      setProvEmail('');
      setProvPassword('');
      await loadStaff();
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Provisioning failed' });
    }
  };

  const handleResetStaffPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetPwTarget) return;
    try {
      await apiFetch(`/api/staff/${resetPwTarget.id}/password`, {
        method: 'PUT',
        body: JSON.stringify({ password: resetPwVal }),
      });
      setNotice({ type: 'ok', text: `Password reset for ${resetPwTarget.name}. Active sessions revoked.` });
      setResetPwTarget(null);
      setResetPwVal('');
    } catch (err: any) {
      setNotice({ type: 'err', text: err?.message || 'Password reset failed' });
    }
  };

  const pendingApproval = staffList.filter((s) => s.status === 'pending_approval');
  const pendingVerification = staffList.filter((s) => s.status === 'pending_verification');

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900">Staff Onboarding &amp; Role Governance</h2>
          <p className="text-xs text-slate-500">
            Review verified applicants (<code className="font-mono">pending_approval</code>), provision staff, reset passwords, and manage access
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadStaff}
            className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700 inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh</span>
          </button>
          {canEdit && (
            <button
              type="button"
              onClick={() => setShowProvisionModal(true)}
              className="px-3.5 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white rounded-lg text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Provision Staff</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-xl text-xs font-medium flex items-center justify-between border ${
            notice.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Pending Administrator Approval Queue */}
      <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-5 space-y-3">
        <h3 className="font-semibold text-sm text-amber-950 flex items-center gap-2">
          <UserCheck className="w-4 h-4 text-amber-700" />
          <span>Awaiting Administrator Approval ({pendingApproval.length})</span>
        </h3>
        {pendingApproval.length === 0 ? (
          <p className="text-xs text-amber-900/80">No verified applicants currently awaiting review.</p>
        ) : (
          <div className="space-y-2.5">
            {pendingApproval.map((s) => (
              <div
                key={s.id}
                className="bg-white border border-amber-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-bold text-slate-900 text-sm">{s.full_name}</div>
                  <div className="text-slate-600">
                    {s.email} · Requested: <strong className="font-mono">{s.requested_position}</strong> · Verified:{' '}
                    {s.verified_at || 'Yes'}
                  </div>
                </div>
                {canApprove && (
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={roleSelections[s.id] || 'sales_officer'}
                      onChange={(e) => setRoleSelections((prev) => ({ ...prev, [s.id]: e.target.value }))}
                      className="px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white text-xs font-medium"
                    >
                      {ROLE_CHOICES.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => handleApprove(s)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] text-white font-semibold rounded-lg"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRejectTarget({ id: s.id, name: s.full_name })}
                      className="inline-flex items-center gap-1 px-3 py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 font-semibold rounded-lg"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>Reject</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {pendingVerification.length > 0 && (
          <div className="pt-2 border-t border-amber-200 text-[11px] text-amber-900">
            Also pending email verification ({pendingVerification.length}):{' '}
            {pendingVerification.map((p) => `${p.full_name} (${p.email})`).join(', ')}
          </div>
        )}
      </div>

      {/* Staff Directory */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
                <th className="py-2.5 px-3">Staff Member</th>
                <th className="py-2.5 px-3">Department</th>
                <th className="py-2.5 px-3">Assigned Role</th>
                <th className="py-2.5 px-3">Status</th>
                <th className="py-2.5 px-3">Approved By</th>
                <th className="py-2.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {staffList.map((s) => {
                const isSelf = String(s.id) === String(currentUser?.numericId);
                const isProtectedSuperAdmin = s.role === 'admin';
                return (
                  <tr key={s.id} className={isProtectedSuperAdmin ? 'bg-amber-50/40' : ''}>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-1.5 font-bold text-slate-900">
                        <span>{s.full_name}</span>
                        {isProtectedSuperAdmin && (
                          <span className="px-1.5 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded font-mono text-[10px] font-bold">
                            SUPER ADMIN
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500">{s.email}</div>
                    </td>
                    <td className="py-2.5 px-3 text-slate-600">{s.department || '—'}</td>
                    <td className="py-2.5 px-3">
                      {canEdit && !isSelf && !isProtectedSuperAdmin && s.status === 'active' ? (
                        <select
                          value={s.role}
                          onChange={(e) => handleRoleUpdate(s.id, e.target.value)}
                          className="px-2 py-1 border border-slate-300 rounded bg-white font-mono text-xs"
                        >
                          {ROLE_CHOICES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-mono font-semibold">{s.role}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                          s.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800'
                            : s.status === 'rejected' || s.status === 'suspended'
                            ? 'bg-rose-50 text-rose-800'
                            : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {s.status}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">{s.approved_by || '—'}</td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {isProtectedSuperAdmin ? (
                          <span className="px-2 py-1 rounded text-[10px] font-mono font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                            Protected Root Account
                          </span>
                        ) : (
                          <>
                            {canEdit && !isSelf && (
                              <button
                                type="button"
                                onClick={() => {
                                  setResetPwTarget({ id: s.id, name: s.full_name });
                                  setResetPwVal('');
                                }}
                                title="Reset staff password"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50"
                              >
                                <KeyRound className="w-3 h-3" />
                                <span>Reset PW</span>
                              </button>
                            )}
                            {canEdit && !isSelf && (s.status === 'active' || s.status === 'suspended') && (
                              <button
                                type="button"
                                onClick={() => handleStatusToggle(s.id, s.status === 'active' ? 'suspended' : 'active')}
                                className={`px-2.5 py-1 rounded text-[11px] font-semibold border ${
                                  s.status === 'active'
                                    ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                    : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                }`}
                              >
                                {s.status === 'active' ? 'Suspend' : 'Reactivate'}
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Reject Reason Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-5 space-y-3 shadow-xl">
            <h4 className="font-bold text-slate-900">Decline Application: {rejectTarget.name}</h4>
            <form onSubmit={handleConfirmReject} className="space-y-3">
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Reason for declining application (recorded in audit log and email outbox)..."
                className="w-full p-2.5 text-xs border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectTarget(null)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-rose-700 text-white rounded-lg text-xs font-semibold"
                >
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Direct Provision Staff Modal */}
      {showProvisionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-5 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900">Direct Provision Staff Account</h4>
              <button type="button" onClick={() => setShowProvisionModal(false)}>
                <X className="w-4 h-4 text-slate-400" />
              </button>
            </div>
            <form onSubmit={handleProvisionStaff} className="space-y-3 text-xs">
              <input
                type="text"
                required
                value={provName}
                onChange={(e) => setProvName(e.target.value)}
                placeholder="Full Name"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <input
                type="email"
                required
                value={provEmail}
                onChange={(e) => setProvEmail(e.target.value)}
                placeholder="Staff Email"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <select
                value={provRole}
                onChange={(e) => setProvRole(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white"
              >
                {ROLE_CHOICES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <input
                type="password"
                required
                minLength={8}
                value={provPassword}
                onChange={(e) => setProvPassword(e.target.value)}
                placeholder="Initial Password (min 8 chars)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowProvisionModal(false)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-[#145A32] text-white rounded-lg font-semibold"
                >
                  Create Active Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Reset Password Modal */}
      {resetPwTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white rounded-xl border border-slate-200 max-w-sm w-full p-5 space-y-3 shadow-xl">
            <h4 className="font-bold text-slate-900">Reset Password: {resetPwTarget.name}</h4>
            <form onSubmit={handleResetStaffPassword} className="space-y-3 text-xs">
              <input
                type="password"
                required
                minLength={8}
                value={resetPwVal}
                onChange={(e) => setResetPwVal(e.target.value)}
                placeholder="New password (min 8 characters)"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetPwTarget(null)}
                  className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-slate-900 text-white rounded-lg font-semibold"
                >
                  Reset Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

// ============================================================================
// AUDIT TRAIL PANEL
// ============================================================================
type AuditCategory = 'all' | 'orders' | 'stock' | 'auth' | 'security';

const AUDIT_CATEGORIES: Array<{ id: AuditCategory; label: string }> = [
  { id: 'all', label: 'All Actions' },
  { id: 'orders', label: 'Order Updates' },
  { id: 'stock', label: 'Stock Modifications' },
  { id: 'auth', label: 'Login Attempts' },
  { id: 'security', label: 'Security Alerts' },
];

export const AuditTabPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canExport = hasPermissionString('audit:export');
  const [logs, setLogs] = useState<any[]>([]);
  const [category, setCategory] = useState<AuditCategory>('all');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        limit: '200',
        category,
        sort: sortOrder,
      });
      if (searchTerm.trim()) {
        params.set('search', searchTerm.trim());
      }
      const data = await apiFetch<any[]>(`/api/audit-logs?${params.toString()}`);
      setLogs(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load audit trail records');
    } finally {
      setLoading(false);
    }
  }, [category, sortOrder, searchTerm]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const handleExportJson = async () => {
    const params = new URLSearchParams({ category, sort: sortOrder });
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    const rows = await apiFetch(`/api/audit-logs/export?${params.toString()}`);
    const blob = new Blob([JSON.stringify(rows, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lymbo-audit-trail-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = async () => {
    const params = new URLSearchParams({ category, sort: sortOrder, format: 'csv' });
    if (searchTerm.trim()) params.set('search', searchTerm.trim());
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
    const token = getStoredToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`/api/audit-logs/export?${params.toString()}`, {
      credentials: 'include',
      headers,
    });
    if (!res.ok) return;
    const csvText = await res.text();
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lymbo-audit-trail-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const alertCount = logs.filter(
    (l) => Boolean(l.details?.securityAlert) || String(l.action || '').startsWith('SECURITY_ALERT_')
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <FileSearch className="w-5 h-5 text-[#145A32]" />
            <span>Audit Trail</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Chronological log of order status updates, stock modifications, login attempts, approvals, and security alerts
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSortOrder((s) => (s === 'desc' ? 'asc' : 'desc'))}
            data-testid="audit-sort-toggle"
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
          </button>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            Refresh
          </button>
          {canExport && (
            <>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                data-testid="audit-export-csv"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button
                type="button"
                onClick={() => void handleExportJson()}
                data-testid="audit-export-json"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export JSON</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Category Filter Bar + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg" role="tablist" aria-label="Audit Event Categories">
          {AUDIT_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            const label =
              cat.id === 'security' && alertCount > 0 && category !== 'security'
                ? `${cat.label} (${alertCount})`
                : cat.label;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`audit-cat-${cat.id}`}
                onClick={() => setCategory(cat.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          data-testid="audit-search-input"
          placeholder="Search actor, action, order, or detail..."
          className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white min-w-[240px]"
        />
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs text-rose-800">
          {error}
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                <th className="py-2.5 px-3">Timestamp (UTC)</th>
                <th className="py-2.5 px-3">Actor</th>
                <th className="py-2.5 px-3">Action</th>
                <th className="py-2.5 px-3">Resource / Target</th>
                <th className="py-2.5 px-3">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    Loading audit log entries...
                  </td>
                </tr>
              )}
              {!loading && logs.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-500">
                    No audit entries match the current filter.
                  </td>
                </tr>
              )}
              {!loading &&
                logs.map((l) => {
                  const isAlert =
                    Boolean(l.details?.securityAlert) || String(l.action || '').startsWith('SECURITY_ALERT_');
                  return (
                    <tr key={l.id} className={isAlert ? 'bg-rose-50/50 hover:bg-rose-50' : 'hover:bg-slate-50/80'}>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {l.logged_at}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className="font-semibold text-slate-900">{l.actor_name || 'System'}</span>
                        <span className="text-slate-400 mx-1.5" aria-hidden="true">·</span>
                        <span className="text-slate-600 font-mono text-[11px]">
                          {l.actor_role === 'super_admin' || l.details?.superAdmin
                            ? 'super_admin'
                            : l.actor_role || 'system'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 font-mono font-semibold">
                        <span className={isAlert ? 'text-rose-700' : 'text-[#145A32]'}>{l.action}</span>
                        {isAlert && (
                          <span className="text-rose-700 ml-1.5 text-[11px]">
                            ({l.details?.severity || 'ALERT'})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-slate-700">
                        {l.resource ? <span className="text-slate-400 mr-1">{l.resource}:</span> : null}
                        <span>{l.target_name || l.target_id || '—'}</span>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 max-w-sm truncate" title={l.details ? JSON.stringify(l.details) : ''}>
                        {l.details ? JSON.stringify(l.details) : '—'}
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// BACKUPS PANEL
// ============================================================================
export const BackupsTabPanel: React.FC = () => {
  const [backups, setBackups] = useState<any[]>([]);
  const [creating, setCreating] = useState(false);

  const loadBackups = useCallback(async () => {
    const list = await apiFetch('/api/backups');
    setBackups(list);
  }, []);

  useEffect(() => {
    loadBackups();
  }, [loadBackups]);

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      await apiFetch('/api/backups', { method: 'POST' });
      await loadBackups();
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (b: any) => {
    const content = await apiFetch(`/api/backups/${b.id}/download`);
    const blob = new Blob([JSON.stringify(content, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = b.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <Database className="w-5 h-5 text-[#145A32]" />
            <span>SHA-256 Verified JSON Database Snapshots</span>
          </h2>
          <p className="text-xs text-slate-500">Full export excluding password hashes, hashed with SHA-256 checksums</p>
        </div>
        <button
          type="button"
          onClick={handleCreateBackup}
          disabled={creating}
          className="px-4 py-2 bg-[#145A32] hover:bg-[#0E4424] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
        >
          <ShieldCheck className="w-4 h-4" />
          <span>{creating ? 'Creating Snapshot...' : 'Create Snapshot'}</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase">
              <th className="py-2.5 px-3">Filename</th>
              <th className="py-2.5 px-3">Created</th>
              <th className="py-2.5 px-3">Size</th>
              <th className="py-2.5 px-3">SHA-256 Checksum</th>
              <th className="py-2.5 px-3 text-right">Download</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {backups.map((b) => (
              <tr key={b.id}>
                <td className="py-2.5 px-3 font-mono font-bold">{b.filename}</td>
                <td className="py-2.5 px-3 text-slate-600">
                  {b.created_at} · {b.created_by}
                </td>
                <td className="py-2.5 px-3 font-mono">{(b.size_bytes / 1024).toFixed(1)} KB</td>
                <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 truncate max-w-[200px]">
                  {b.checksum}
                </td>
                <td className="py-2.5 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleDownload(b)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 border border-slate-300 hover:bg-slate-50 rounded text-xs font-semibold"
                  >
                    <Download className="w-3 h-3" />
                    <span>JSON</span>
                  </button>
                </td>
              </tr>
            ))}
            {!backups.length && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-500">
                  No snapshots taken yet. Click Create Snapshot above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// ============================================================================
// EMAIL OUTBOX PANEL
// ============================================================================
export const OutboxTabPanel: React.FC = () => {
  const [emails, setEmails] = useState<any[]>([]);

  const loadEmails = useCallback(async () => {
    const list = await apiFetch('/api/email-outbox');
    setEmails(list);
  }, []);

  useEffect(() => {
    loadEmails();
  }, [loadEmails]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 flex items-center gap-2">
            <Mail className="w-5 h-5 text-[#145A32]" />
            <span>Simulated Email Outbox Log</span>
          </h2>
          <p className="text-xs text-slate-500">
            All verification codes, order approval Paybill confirmations (duplicate-guarded), and admin notices queued by the server
          </p>
        </div>
        <button
          type="button"
          onClick={loadEmails}
          className="px-3 py-2 border border-slate-300 rounded-lg text-xs font-semibold text-slate-700"
        >
          Refresh
        </button>
      </div>

      <div className="space-y-3">
        {emails.map((em) => {
          const isOrderApproval = em.type === 'order_approval_payment';
          const meta = em.metadata || null;
          return (
            <div
              key={em.id}
              data-testid={`outbox-email-${em.id}`}
              className="bg-white border border-slate-200 rounded-xl p-4 text-xs space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold text-slate-900">{em.subject}</span>
                <span className="font-mono text-slate-400">{em.sent_at}</span>
              </div>
              <div className="text-slate-500">
                To: <strong className="text-slate-700">{em.to_email}</strong> · Type:{' '}
                <code className="font-mono bg-slate-100 px-1.5 py-0.5 rounded">{em.type}</code>
                {em.order_id ? ` · Order ID #${em.order_id}` : ''}
              </div>

              {isOrderApproval && meta && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-emerald-50/70 border border-emerald-200 rounded-lg p-3">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      Order Reference
                    </div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums">
                      {meta.orderNumber || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      M-Pesa Paybill
                    </div>
                    <div className="font-mono font-bold text-[#145A32] tabular-nums">
                      {meta.paybillNumber || '625625'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      Account Number
                    </div>
                    <div className="font-mono font-bold text-slate-900 tabular-nums">
                      {meta.accountNumber || meta.orderNumber || '—'}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-emerald-800 font-semibold">
                      Amount to Be Paid
                    </div>
                    <div className="font-mono font-bold text-[#145A32] tabular-nums">
                      KES{' '}
                      {Number(meta.amountToPay ?? meta.amountDueKes ?? 0).toLocaleString('en-KE', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </div>
                  </div>
                </div>
              )}

              <p className="text-slate-700 pt-1 whitespace-pre-line leading-relaxed">{em.body}</p>
            </div>
          );
        })}
        {!emails.length && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
            No outbox messages recorded yet.
          </div>
        )}
      </div>
    </div>
  );
};
