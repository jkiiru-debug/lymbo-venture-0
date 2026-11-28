import React, { useEffect, useState, useCallback } from 'react';
import { MessageSquare, RefreshCw } from 'lucide-react';
import { apiFetch } from '../../../utils/lymboApi';
import { useRoleGuard } from '../../RoleGuard';
import { TestimonialsManagerPanel } from './TestimonialsManagerPanel';
import { SeasonalOffersManagerPanel } from './SeasonalOffersManagerPanel';

export const SupportTabPanel: React.FC<{
  initialSubTab?: 'tickets' | 'testimonials' | 'offers';
}> = ({ initialSubTab = 'tickets' }) => {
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
              subTab === 'tickets' ? 'bg-white text-[#145A32] shadow-xs' : 'text-slate-600 hover:text-slate-900'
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
              subTab === 'offers' ? 'bg-white text-[#145A32] shadow-xs' : 'text-slate-600 hover:text-slate-900'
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
            <form
              onSubmit={handleCreate}
              className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-4 gap-3 text-xs"
            >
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
