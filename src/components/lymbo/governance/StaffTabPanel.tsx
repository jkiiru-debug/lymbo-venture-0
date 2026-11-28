import React, { useEffect, useState, useCallback } from 'react';
import { CheckCircle2, KeyRound, RefreshCw, UserCheck, UserPlus, UserX, X } from 'lucide-react';
import { apiFetch } from '../../../utils/lymboApi';
import { useRoleGuard } from '../../RoleGuard';

const ROLE_CHOICES = [
  'sales_officer',
  'dispatch_officer',
  'accounts_officer',
  'customer_support',
  'manager',
];

export const StaffTabPanel: React.FC = () => {
  const { user: currentUser, hasPermissionString } = useRoleGuard();
  const canApprove = hasPermissionString('staff:approve');
  const canEdit = hasPermissionString('staff:edit');

  const [staffList, setStaffList] = useState<any[]>([]);
  const [roleSelections, setRoleSelections] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [rejectTarget, setRejectTarget] = useState<{ id: number; name: string } | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [showProvisionModal, setShowProvisionModal] = useState(false);
  const [provName, setProvName] = useState('');
  const [provEmail, setProvEmail] = useState('');
  const [provRole, setProvRole] = useState('sales_officer');
  const [provPassword, setProvPassword] = useState('');

  const [resetPwTarget, setResetPwTarget] = useState<{ id: number; name: string } | null>(null);
  const [resetPwVal, setResetPwVal] = useState('');

  const loadStaff = useCallback(async () => {
    const list = await apiFetch<any[]>('/api/staff');
    setStaffList(list);
    const defaults: Record<number, string> = {};
    list.forEach((s) => {
      defaults[s.id] =
        s.requested_position && s.requested_position !== 'unassigned' ? s.requested_position : 'sales_officer';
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
                                onClick={() =>
                                  handleStatusToggle(s.id, s.status === 'active' ? 'suspended' : 'active')
                                }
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
                <button type="submit" className="px-3 py-1.5 bg-rose-700 text-white rounded-lg text-xs font-semibold">
                  Confirm Rejection
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
                <button type="submit" className="px-3.5 py-1.5 bg-[#145A32] text-white rounded-lg font-semibold">
                  Create Active Staff
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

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
                <button type="submit" className="px-3.5 py-1.5 bg-slate-900 text-white rounded-lg font-semibold">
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
