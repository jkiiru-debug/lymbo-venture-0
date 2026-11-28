import React, { useEffect, useState, useCallback } from 'react';
import { Percent, RefreshCw, Tag, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../../utils/lymboApi';
import { useRoleGuard } from '../../RoleGuard';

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
