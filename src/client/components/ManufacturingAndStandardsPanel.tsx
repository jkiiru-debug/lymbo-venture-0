import React, { useState } from 'react';
import { Building2, Factory, GitBranch, History, ShieldCheck } from 'lucide-react';
import type { FullEvaluationBundle, ProjectRevision } from '../../shared/types.ts';
import { ProvenanceBadge, StatusStamp, WhatThisMeans } from './ProvenanceBadge.tsx';

export function ManufacturingAndStandardsPanel({
  bundle,
  revisions,
  onCommitRevision,
  onRestoreRevision,
}: {
  bundle: FullEvaluationBundle;
  revisions: ProjectRevision[];
  onCommitRevision: (summary: string) => void;
  onRestoreRevision: (revId: string) => void;
}) {
  const { dfm, standards, bim, project } = bundle;
  const [revSummary, setRevSummary] = useState('');

  return (
    <div className="space-y-4">
      {/* Manufacturing / DFM Checks */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Factory className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Manufacturing &amp; DFM Checks — {dfm.process}
            </h3>
            <StatusStamp status={dfm.overallStatus} label={`${dfm.readinessScore}% Ready`} />
          </div>
          <ProvenanceBadge kind={dfm.provenance} />
        </div>

        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mb-3">
          {dfm.takeaway}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {dfm.checks.map((chk) => (
            <div
              key={chk.id}
              className="rounded-md border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/60 dark:bg-slate-950/60"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {chk.ruleName}
                </div>
                <StatusStamp status={chk.status} />
              </div>
              <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span>Measured: {chk.measuredValue}</span>
                <span>Target: {chk.recommendedLimit}</span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-300 mt-1.5">{chk.takeaway}</p>
              <WhatThisMeans explanation={chk.whatThisMeans} />
            </div>
          ))}
        </div>
      </div>

      {/* Standards Compliance */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Standards &amp; Code Compliance
            </h3>
          </div>
          <ProvenanceBadge kind="standards_table" />
        </div>

        <div className="space-y-3">
          {standards.map((st) => (
            <div
              key={st.code}
              className="rounded-md border border-slate-200 dark:border-slate-800 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-400">
                    {st.code}
                  </span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {st.title}
                  </span>
                </div>
                <StatusStamp status={st.status} />
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                {st.requirement} — <span className="font-mono tabular-nums font-medium">{st.currentValue}</span>
              </div>
              <p className="text-xs text-slate-800 dark:text-slate-200 mt-1">{st.takeaway}</p>
              <WhatThisMeans explanation={st.whatThisMeans} />
            </div>
          ))}
        </div>
      </div>

      {/* BIM / Structural Coordination (Highlighted prominently for Structural, accessible for all) */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              BIM / Structural Coordination ({bim.projectCode})
            </h3>
            <StatusStamp status={bim.status} />
          </div>
          <ProvenanceBadge kind={bim.provenance} />
        </div>

        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mb-3">
          {bim.takeaway}
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs mb-3">
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2.5">
            <div className="text-slate-500 dark:text-slate-400">Governing Load Combination</div>
            <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5">{bim.governingLoadCombo}</div>
            <div className="text-[11px] text-slate-500 mt-1">
              Axes: {bim.gridAxes.join(' · ')}
            </div>
          </div>
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2.5">
            <div className="text-slate-500 dark:text-slate-400">IFC4 Model Readiness</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100 mt-0.5">
              {bim.ifcEntityCount} IFC4 entities · {bim.clashCount} clashes
            </div>
            <div className="text-[11px] text-slate-500 mt-1">
              Elevations: {bim.elevationLevelsMm.map((e) => `${e} mm`).join(' / ')}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                <th className="py-1.5 pr-3 font-medium">Support Grid Node</th>
                <th className="py-1.5 pr-3 font-medium text-right">Vertical Reaction</th>
                <th className="py-1.5 pr-3 font-medium text-right">Horizontal Shear</th>
                <th className="py-1.5 font-medium text-right">Base Moment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {bim.supportReactionsKn.map((r) => (
                <tr key={r.supportId}>
                  <td className="py-1.5 pr-3 font-medium">{r.supportId}</td>
                  <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{r.verticalKn} kN</td>
                  <td className="py-1.5 pr-3 text-right font-mono tabular-nums">{r.horizontalKn} kN</td>
                  <td className="py-1.5 text-right font-mono tabular-nums">{r.momentKnm} kN·m</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <WhatThisMeans explanation={bim.whatThisMeans} />
      </div>

      {/* Revision History & Diffs */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Revision History &amp; Diffs (Active: v{project.activeRevision})
            </h3>
          </div>
          <ProvenanceBadge kind="deterministic_calc" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onCommitRevision(revSummary.trim() || `Checkpoint v${project.activeRevision + 1}`);
            setRevSummary('');
          }}
          className="flex flex-wrap gap-2 mb-4"
        >
          <input
            type="text"
            placeholder="Describe what changed in this revision..."
            value={revSummary}
            onChange={(e) => setRevSummary(e.target.value)}
            className="flex-1 min-w-[220px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white px-3 py-1.5 text-xs font-medium whitespace-nowrap"
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>Commit Revision Snapshot</span>
          </button>
        </form>

        <div className="space-y-2.5">
          {revisions.map((rev) => (
            <div
              key={rev.id}
              className="rounded-md border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/50 dark:bg-slate-950/40"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    v{rev.version}
                  </span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{rev.summary}</span>
                  <span className="mx-1.5 text-slate-400">·</span>
                  <span className="text-slate-500">{rev.authorName}</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                    {rev.metricsSummary.massKg} kg · SF {rev.metricsSummary.minSafetyFactor}
                  </span>
                  <StatusStamp status={rev.metricsSummary.overallStatus} />
                  {rev.version !== project.activeRevision && (
                    <button
                      type="button"
                      onClick={() => onRestoreRevision(rev.id)}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Restore
                    </button>
                  )}
                </div>
              </div>

              {rev.diff && (rev.diff.changedParams.length > 0 || rev.diff.materialChanged) && (
                <div className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-800 text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                  {rev.diff.materialChanged && (
                    <span>
                      Material: {rev.diff.materialChanged.before} → {rev.diff.materialChanged.after}
                    </span>
                  )}
                  {rev.diff.changedParams.map((cp) => (
                    <span key={cp.key}>
                      {cp.key}: {cp.before ?? '—'} → {cp.after ?? '—'}
                    </span>
                  ))}
                  {rev.diff.safetyFactorDelta !== null && (
                    <span>
                      ΔSF: {rev.diff.safetyFactorDelta >= 0 ? '+' : ''}{rev.diff.safetyFactorDelta}
                    </span>
                  )}
                  {rev.diff.massDeltaKg !== null && (
                    <span>
                      ΔMass: {rev.diff.massDeltaKg >= 0 ? '+' : ''}{rev.diff.massDeltaKg} kg
                    </span>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
