import React, { useEffect, useState } from 'react';
import { Check, Database, Lock, LogOut, Plus, Shield, UserCheck } from 'lucide-react';
import type {
  AuditLogEntry,
  AuthUser,
  Discipline,
  DisciplinePluginDescriptor,
  MaterialSpec,
  TemplatePreset,
} from '../../shared/types.ts';
import { studioApi } from '../api/client.ts';
import { useStudioStore } from '../store/studioStore.ts';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';

export function TemplatesGalleryView({
  templates,
  materials,
  onCreateFromTemplate,
}: {
  templates: TemplatePreset[];
  materials: MaterialSpec[];
  onCreateFromTemplate: (name: string, templateId: string, materialId: string) => void;
}) {
  const [filter, setFilter] = useState<Discipline | 'all'>('all');
  const [selectedTpl, setSelectedTpl] = useState<TemplatePreset | null>(null);
  const [projName, setProjName] = useState('');
  const [matId, setMatId] = useState('');

  const filtered = templates.filter((t) => filter === 'all' || t.discipline === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Starter Engineering Templates
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Launch a parametric assembly pre-loaded with verified materials, 2D/3D geometry, and deterministic checks.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
          {(['all', 'mechanical', 'structural', 'product'] as const).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setFilter(d)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap ${
                filter === d
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
            >
              {d === 'all' ? 'All Disciplines' : d}
            </button>
          ))}
        </div>
      </div>

      {selectedTpl && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCreateFromTemplate(
              projName.trim() || selectedTpl.name,
              selectedTpl.id,
              matId || selectedTpl.defaultMaterialId
            );
            setSelectedTpl(null);
          }}
          className="rounded-lg border border-blue-300 dark:border-blue-700 bg-blue-50/50 dark:bg-blue-950/30 p-4 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Create New Project from {selectedTpl.name}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedTpl(null)}
              className="text-xs text-slate-500 hover:underline"
            >
              Cancel
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="Project name"
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <select
              value={matId}
              onChange={(e) => setMatId(e.target.value)}
              className="rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              {materials
                .filter((m) => m.disciplines.includes(selectedTpl.discipline))
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white px-4 py-1.5 text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create &amp; Open Workspace</span>
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((tpl) => (
          <div
            key={tpl.id}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between"
          >
            <div>
              <div className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                {tpl.discipline} · {tpl.parameters.length} parameters
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 mt-1">
                {tpl.name}
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1.5 leading-relaxed">
                {tpl.summary}
              </p>
              <div className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
                Standards: {tpl.applicableStandards.join(' · ')}
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-xs font-mono text-slate-600 dark:text-slate-300">
                {tpl.defaultSpecs.manufacturingProcess.replace('_', ' ')}
              </span>
              <button
                type="button"
                onClick={() => {
                  setSelectedTpl(tpl);
                  setProjName(`${tpl.name} #2`);
                  setMatId(tpl.defaultMaterialId);
                }}
                className="rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white px-3 py-1.5 text-xs font-medium"
              >
                Use Template
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function StandardsReferenceView({
  materials,
  plugins,
}: {
  materials: MaterialSpec[];
  plugins: DisciplinePluginDescriptor[];
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Verified Material Library &amp; Discipline Plugins
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            All strength, stiffness, and thermal properties are sourced from ASTM, ISO, ASM, and Eurocode tables.
          </p>
        </div>
        <ProvenanceBadge kind="standards_table" />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {plugins.map((pl) => (
          <div
            key={pl.discipline}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
          >
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{pl.title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{pl.description}</p>
            <div className="mt-3 text-[11px] text-slate-500 dark:text-slate-400 space-y-1">
              <div><strong className="text-slate-700 dark:text-slate-200">Calculators:</strong> {pl.calculators.join(', ')}</div>
              <div><strong className="text-slate-700 dark:text-slate-200">Standards:</strong> {pl.standards.join(', ')}</div>
              <div><strong className="text-slate-700 dark:text-slate-200">Exports:</strong> {pl.exportFormats.join(', ')}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-2 pr-3 font-medium">Material</th>
              <th className="py-2 pr-3 font-medium">Standard Ref</th>
              <th className="py-2 pr-3 font-medium text-right">Density</th>
              <th className="py-2 pr-3 font-medium text-right">E (GPa)</th>
              <th className="py-2 pr-3 font-medium text-right">Yield (MPa)</th>
              <th className="py-2 pr-3 font-medium text-right">Max Temp</th>
              <th className="py-2 font-medium">DFM Guidance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {materials.map((m) => (
              <tr key={m.id}>
                <td className="py-2 pr-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">{m.name}</td>
                <td className="py-2 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 whitespace-nowrap">{m.standardRef}</td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">{m.densityKgM3}</td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">{m.youngsModulusGPa}</td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">{m.yieldStrengthMPa}</td>
                <td className="py-2 pr-3 text-right font-mono tabular-nums">{m.maxServiceTempC} °C</td>
                <td className="py-2 text-slate-600 dark:text-slate-300 max-w-sm">{m.dfmNotes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AccountAndAdminView() {
  const authUser = useStudioStore((s) => s.authUser);
  const setAuth = useStudioStore((s) => s.setAuth);

  const [adminConfigured, setAdminConfigured] = useState<boolean>(true);
  const [dbInfo, setDbInfo] = useState<{
    activeDriver: string;
    configuredDriver: string;
    sqlitePath: string;
    postgresConfigured: boolean;
  } | null>(null);
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [adminData, setAdminData] = useState<{
    users: AuthUser[];
    auditLogs: AuditLogEntry[];
    totalCalculationRuns: number;
  } | null>(null);

  useEffect(() => {
    studioApi.getAuthStatus().then((res) => {
      setAdminConfigured(res.adminConfigured);
      setDbInfo(res.database);
      if (res.user && !authUser) {
        setAuth(res.user, useStudioStore.getState().authToken);
      }
    }).catch(() => {});
  }, [authUser, setAuth]);

  useEffect(() => {
    if (authUser?.role === 'admin') {
      studioApi.getAdminOverview().then((res) => {
        setAdminData({
          users: res.users,
          auditLogs: res.auditLogs,
          totalCalculationRuns: res.totalCalculationRuns,
        });
      }).catch(() => {});
    } else {
      setAdminData(null);
    }
  }, [authUser]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      if (!adminConfigured) {
        const res = await studioApi.claimAdmin(email, name, password);
        setAuth(res.user, res.token);
        setAdminConfigured(true);
        setStatusMsg('First-run Admin account claimed and signed in.');
      } else if (mode === 'register') {
        const res = await studioApi.register(email, name, password);
        setAuth(res.user, res.token);
        setStatusMsg('Engineer account registered.');
      } else {
        const res = await studioApi.login(email, password);
        setAuth(res.user, res.token);
        setStatusMsg('Signed in successfully.');
      }
      setPassword('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed.');
    }
  };

  const handleLogout = async () => {
    await studioApi.logout().catch(() => {});
    setAuth(null, null);
    setStatusMsg('Signed out.');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center gap-2 mb-3">
            <Shield className="w-4 h-4 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {authUser
                ? 'Active Engineering Account'
                : !adminConfigured
                  ? 'First-Run Admin Setup'
                  : mode === 'login'
                    ? 'Sign In to Kinetix Studio'
                    : 'Register Engineer Account'}
            </h2>
          </div>

          {authUser ? (
            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-950/60">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                      {authUser.name}
                    </div>
                    <div className="text-slate-500 mt-0.5">{authUser.email}</div>
                  </div>
                  <span className="inline-flex items-center gap-1 rounded border border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950 px-2 py-0.5 text-xs font-semibold capitalize text-blue-800 dark:text-blue-200">
                    <UserCheck className="w-3.5 h-3.5" />
                    {authUser.role}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {!adminConfigured && (
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  No admin password is set in environment variables yet. Claim the initial Studio Admin account below to lock admin controls and audit logs.
                </p>
              )}
              {adminConfigured && (
                <div className="flex gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-md w-fit">
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className={`px-3 py-1 text-xs font-medium rounded ${
                      mode === 'login' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Sign In
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('register')}
                    className={`px-3 py-1 text-xs font-medium rounded ${
                      mode === 'register' ? 'bg-white dark:bg-slate-950 shadow-sm' : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    Register
                  </button>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engineer@company.com"
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              </div>

              {(!adminConfigured || mode === 'register') && (
                <div>
                  <label className="block text-xs font-medium mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Alex Rivera"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium mb-1">Password (min 8 chars)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              </div>

              {errorMsg && <p className="text-xs text-rose-600">{errorMsg}</p>}
              {statusMsg && <p className="text-xs text-emerald-600">{statusMsg}</p>}

              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white px-4 py-1.5 text-xs font-medium"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{!adminConfigured ? 'Claim Admin Account' : mode === 'login' ? 'Sign In' : 'Create Account'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Persistence & Security Posture */}
        <div className="lg:col-span-6 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-blue-600" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Persistence &amp; Guardrail Architecture
            </h3>
          </div>
          {dbInfo && (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="rounded border border-slate-200 dark:border-slate-800 p-2.5">
                <div className="text-slate-500">Active Engine</div>
                <div className="font-mono font-semibold uppercase">{dbInfo.activeDriver} (WAL)</div>
              </div>
              <div className="rounded border border-slate-200 dark:border-slate-800 p-2.5">
                <div className="text-slate-500">PostgreSQL Multi-User</div>
                <div className="font-mono font-semibold">
                  {dbInfo.postgresConfigured ? 'DATABASE_URL Ready' : 'SQLite Embedded'}
                </div>
              </div>
            </div>
          )}
          <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
            <li className="flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Deterministic engineering math runs independently of AI generation.</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>All SQLite queries are parameterized; WAL/journal files and export zips are git-ignored.</span>
            </li>
            <li className="flex items-center gap-2">
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>Passwords are salted and scrypt-hashed; Bearer sessions are held strictly in memory.</span>
            </li>
          </ul>
        </div>
      </div>

      {/* Admin Audit & Users Overview */}
      {authUser?.role === 'admin' && adminData && (
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Admin Audit Log &amp; Registered Engineers ({adminData.users.length} users · {adminData.totalCalculationRuns} logged runs)
            </h3>
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-1.5 pr-3 font-medium">Timestamp</th>
                  <th className="py-1.5 pr-3 font-medium">Actor</th>
                  <th className="py-1.5 pr-3 font-medium">Action</th>
                  <th className="py-1.5 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {adminData.auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-1.5 pr-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {log.createdAt.slice(0, 19).replace('T', ' ')}
                    </td>
                    <td className="py-1.5 pr-3">{log.actorEmail}</td>
                    <td className="py-1.5 pr-3 font-mono text-[11px]">{log.action}</td>
                    <td className="py-1.5 text-slate-600 dark:text-slate-300">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
