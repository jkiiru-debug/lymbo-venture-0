import React, { useEffect, useState, useCallback } from 'react';
import { Camera, ImageOff, RefreshCw, Star, Trash2, X } from 'lucide-react';
import { apiFetch } from '../../../utils/lymboApi';
import { useRoleGuard } from '../../RoleGuard';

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

export const TestimonialsManagerPanel: React.FC = () => {
  const { hasPermissionString } = useRoleGuard();
  const canEdit = hasPermissionString('support:edit');

  const [testimonials, setTestimonials] = useState<AdminTestimonial[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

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
