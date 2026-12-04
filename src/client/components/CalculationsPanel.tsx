import React from 'react';
import { Calculator, ShieldAlert } from 'lucide-react';
import type { FullEvaluationBundle } from '../../shared/types.ts';
import { ProvenanceBadge, StatusStamp, WhatThisMeans } from './ProvenanceBadge.tsx';

export function CalculationsPanel({
  bundle,
  onRunLoggedEval,
  evaluating,
}: {
  bundle: FullEvaluationBundle;
  onRunLoggedEval: () => void;
  evaluating: boolean;
}) {
  const { calculations, interference, overallCalcStatus } = bundle;

  return (
    <div className="space-y-4">
      {/* Summary Header */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <Calculator className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Deterministic Mechanical &amp; Structural Calculations
            </h3>
            <StatusStamp status={overallCalcStatus} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            All values below are computed strictly by closed-form engineering equations using verified material properties — never estimated by AI.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <ProvenanceBadge kind="deterministic_calc" />
          <button
            type="button"
            onClick={onRunLoggedEval}
            disabled={evaluating}
            className="rounded-md bg-blue-700 hover:bg-blue-800 disabled:opacity-50 text-white px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap"
          >
            {evaluating ? 'Recording Run...' : 'Record Verified Run'}
          </button>
        </div>
      </div>

      {/* Deterministic Calc Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {calculations.map((calc) => (
          <div
            key={calc.id}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {calc.category} · {calc.inputsSummary}
                  </div>
                  <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                    {calc.name}
                  </h4>
                </div>
                <StatusStamp status={calc.status} />
              </div>

              {/* Plain-language takeaway */}
              <p className="mt-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                {calc.takeaway}
              </p>

              {/* Exact metrics */}
              <div className="mt-3 grid grid-cols-3 gap-2 rounded-md bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2.5 text-xs">
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Calculated</div>
                  <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {calc.value} {calc.unit}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">Limit</div>
                  <div className="font-mono font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                    {calc.limitValue} {calc.limitUnit}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {calc.safetyFactor !== null ? 'Safety Factor' : 'Margin'}
                  </div>
                  <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    {calc.safetyFactor !== null
                      ? `SF ${calc.safetyFactor}${calc.targetSafetyFactor ? ` / ${calc.targetSafetyFactor}` : ''}`
                      : `${calc.marginPct >= 0 ? '+' : ''}${calc.marginPct}%`}
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-2">
              <div className="flex items-center justify-between pt-2">
                <ProvenanceBadge kind={calc.provenance} />
                <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  Margin: {calc.marginPct >= 0 ? '+' : ''}{calc.marginPct}%
                </span>
              </div>
              <WhatThisMeans
                explanation={calc.whatThisMeans}
                assumptions={calc.assumptions}
                formula={calc.formula}
              />
            </div>
          </div>
        ))}
      </div>

      {/* Assembly Interference & Clearance Checks */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Assembly Interference &amp; Clearance Checks
            </h3>
            <StatusStamp status={interference.overallStatus} />
          </div>
          <ProvenanceBadge kind={interference.provenance} />
        </div>

        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mb-3">
          {interference.takeaway}
        </p>

        <div className="space-y-2">
          {interference.pairs.map((pair) => (
            <div
              key={pair.id}
              className="rounded-md border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/70 dark:bg-slate-950/60"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {pair.partAName} ↔ {pair.partBName}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    Clearance: {pair.clearanceMm} mm (req ≥ {pair.requiredClearanceMm} mm)
                  </span>
                  <StatusStamp
                    status={pair.status}
                    label={pair.status === 'clash' ? 'Clash' : pair.status === 'tight' ? 'Tight' : 'Clear'}
                  />
                </div>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">{pair.takeaway}</p>
              <WhatThisMeans explanation={pair.whatThisMeans} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
