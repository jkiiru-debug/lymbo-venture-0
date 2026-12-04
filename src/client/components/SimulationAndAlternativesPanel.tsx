import React, { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, GitCompare, Sparkles, Trash2, Zap } from 'lucide-react';
import type {
  DesignAlternative,
  FullEvaluationBundle,
  OptimizationResult,
} from '../../shared/types.ts';
import { ProvenanceBadge, StatusStamp, WhatThisMeans } from './ProvenanceBadge.tsx';

export function SimulationAndAlternativesPanel({
  bundle,
  alternatives,
  optimization,
  optimizing,
  onRunOptimize,
  onApplyOptimized,
  onSaveAlternative,
  onPromoteAlternative,
  onDeleteAlternative,
}: {
  bundle: FullEvaluationBundle;
  alternatives: DesignAlternative[];
  optimization: OptimizationResult | null;
  optimizing: boolean;
  onRunOptimize: () => void;
  onApplyOptimized: (params: Record<string, number>) => void;
  onSaveAlternative: (name: string, notes: string) => void;
  onPromoteAlternative: (altId: string) => void;
  onDeleteAlternative: (altId: string) => void;
}) {
  const { simulation } = bundle;
  const [altName, setAltName] = useState('');
  const [altNotes, setAltNotes] = useState('');

  return (
    <div className="space-y-4">
      {/* Multi-Node FEA Simulation */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {simulation.solverName}
            </h3>
            <StatusStamp status={simulation.status} />
          </div>
          <ProvenanceBadge kind={simulation.provenance} />
        </div>

        <p className="text-xs font-medium text-slate-800 dark:text-slate-200 mb-3">
          {simulation.takeaway}
        </p>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs mb-4">
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
            <div className="text-slate-500 dark:text-slate-400">Peak Von Mises</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {simulation.peakVonMisesMPa} MPa
            </div>
          </div>
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
            <div className="text-slate-500 dark:text-slate-400">Max Deflection</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {simulation.peakDeflectionMm} mm
            </div>
          </div>
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
            <div className="text-slate-500 dark:text-slate-400">Min Safety Factor</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              SF {simulation.minSafetyFactor}
            </div>
          </div>
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
            <div className="text-slate-500 dark:text-slate-400">1st Natural Freq</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {simulation.firstNaturalFreqHz} Hz
            </div>
          </div>
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
            <div className="text-slate-500 dark:text-slate-400">2nd Mode Freq</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {simulation.secondNaturalFreqHz} Hz
            </div>
          </div>
          <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
            <div className="text-slate-500 dark:text-slate-400">Thermal ΔL</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {simulation.thermalExpansionMm} mm
            </div>
          </div>
        </div>

        {/* Stress & Deflection Distribution Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="rounded border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/40 dark:bg-slate-950/50">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Von Mises Stress Profile Along Span (MPa)
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={simulation.stations}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.4} />
                  <XAxis dataKey="positionMm" tick={{ fontSize: 10 }} unit="mm" />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="vonMisesMPa" name="Von Mises (MPa)" stroke="#1d4ed8" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded border border-slate-200 dark:border-slate-800 p-3 bg-slate-50/40 dark:bg-slate-950/50">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mb-2">
              Elastic Deflection Curve Along Span (mm)
            </div>
            <div className="h-44 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={simulation.stations}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#cbd5e1" opacity={0.4} />
                  <XAxis dataKey="positionMm" tick={{ fontSize: 10 }} unit="mm" />
                  <YAxis tick={{ fontSize: 10 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="deflectionMm" name="Deflection (mm)" stroke="#0f766e" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        <WhatThisMeans explanation={simulation.whatThisMeans} assumptions={simulation.assumptions} />
      </div>

      {/* Deterministic Parameter Optimizer */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2">
            <Zap className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Deterministic Mass &amp; Margin Optimizer
            </h3>
            <ProvenanceBadge kind="deterministic_calc" />
          </div>
          <button
            type="button"
            onClick={onRunOptimize}
            disabled={optimizing}
            className="rounded-md bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white dark:text-slate-900 text-white px-3 py-1.5 text-xs font-medium transition-colors"
          >
            {optimizing ? 'Sweeping Design Space...' : 'Optimize Dimensions'}
          </button>
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Evaluates parametric thickness and cross-section combinations deterministically to minimize mass while keeping Safety Factor ≥ {bundle.project.specs.targetSafetyFactor} and deflection within bounds.
        </p>

        {optimization && (
          <div className="mt-3 rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/30 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {optimization.takeaway}
              </div>
              <button
                type="button"
                onClick={() => onApplyOptimized(optimization.optimizedParams)}
                className="rounded bg-blue-700 hover:bg-blue-800 text-white px-2.5 py-1 text-xs font-medium"
              >
                Apply Optimized Values
              </button>
            </div>
            <div className="flex flex-wrap gap-4 text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300">
              <span>Baseline: {optimization.baselineMassKg} kg (SF {optimization.baselineSafetyFactor})</span>
              <span>Optimized: {optimization.optimizedMassKg} kg (SF {optimization.optimizedSafetyFactor})</span>
              <span>Evaluated: {optimization.iterationsEvaluated} configs</span>
            </div>
            <WhatThisMeans explanation={optimization.whatThisMeans} />
          </div>
        )}
      </div>

      {/* Design Alternatives Comparison */}
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <GitCompare className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Design Alternatives Comparison ({alternatives.length})
            </h3>
          </div>
          <ProvenanceBadge kind="deterministic_calc" />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSaveAlternative(
              altName.trim() || `Variant (${bundle.material.name})`,
              altNotes.trim() || 'Captured from workspace'
            );
            setAltName('');
            setAltNotes('');
          }}
          className="flex flex-wrap gap-2 mb-4"
        >
          <input
            type="text"
            placeholder="Variant name (e.g., 7075 Lightweight)"
            value={altName}
            onChange={(e) => setAltName(e.target.value)}
            className="flex-1 min-w-[180px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <input
            type="text"
            placeholder="Trade-off notes..."
            value={altNotes}
            onChange={(e) => setAltNotes(e.target.value)}
            className="flex-1 min-w-[180px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          />
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white px-3 py-1.5 text-xs font-medium whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Capture Current Variant</span>
          </button>
        </form>

        {alternatives.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            No saved alternatives yet. Capture your current configuration, tweak material or plate thickness, and capture another variant to compare trade-offs side by side.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Variant</th>
                  <th className="py-2 pr-3 font-medium">Material</th>
                  <th className="py-2 pr-3 font-medium text-right">Mass</th>
                  <th className="py-2 pr-3 font-medium text-right">Cost</th>
                  <th className="py-2 pr-3 font-medium text-right">Peak Stress</th>
                  <th className="py-2 pr-3 font-medium text-right">Min SF</th>
                  <th className="py-2 pr-3 font-medium text-right">DFM</th>
                  <th className="py-2 pr-3 font-medium">Status</th>
                  <th className="py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {alternatives.map((alt) => (
                  <tr key={alt.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-2 pr-3">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{alt.name}</div>
                      <div className="text-[11px] text-slate-500">{alt.notes}</div>
                    </td>
                    <td className="py-2 pr-3 text-slate-700 dark:text-slate-300">{alt.materialName}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{alt.metrics.massKg} kg</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">${alt.metrics.estimatedCostUsd.toFixed(2)}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{alt.metrics.peakStressMPa} MPa</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{alt.metrics.minSafetyFactor}</td>
                    <td className="py-2 pr-3 text-right font-mono tabular-nums">{alt.metrics.dfmReadiness}%</td>
                    <td className="py-2 pr-3">
                      <StatusStamp status={alt.metrics.overallStatus} />
                    </td>
                    <td className="py-2 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onPromoteAlternative(alt.id)}
                        className="text-blue-700 dark:text-blue-400 hover:underline mr-2 font-medium"
                      >
                        Load
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteAlternative(alt.id)}
                        aria-label={`Delete ${alt.name}`}
                        className="text-slate-400 hover:text-rose-600 inline-flex items-center"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
