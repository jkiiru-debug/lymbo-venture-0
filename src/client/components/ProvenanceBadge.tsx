import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Box,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  FileText,
  Globe,
  HelpCircle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { CheckStatus, ProvenanceKind } from '../../shared/types.ts';

const PROVENANCE_CONFIG: Record<
  ProvenanceKind,
  { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }
> = {
  deterministic_calc: {
    label: 'Deterministic Calc',
    icon: Calculator,
    cls: 'border-blue-200 bg-blue-50/80 text-blue-800 dark:border-blue-800 dark:bg-blue-950/60 dark:text-blue-200',
  },
  cad_interference: {
    label: 'CAD / Interference',
    icon: Box,
    cls: 'border-cyan-200 bg-cyan-50/80 text-cyan-800 dark:border-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-200',
  },
  simulation: {
    label: 'Simulation',
    icon: Cpu,
    cls: 'border-indigo-200 bg-indigo-50/80 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/60 dark:text-indigo-200',
  },
  standards_table: {
    label: 'Standards / Material Table',
    icon: BookOpen,
    cls: 'border-slate-300 bg-slate-100 text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
  },
  uploaded_document: {
    label: 'Uploaded Document',
    icon: FileText,
    cls: 'border-amber-200 bg-amber-50/80 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200',
  },
  web_research: {
    label: 'Web Research',
    icon: Globe,
    cls: 'border-teal-200 bg-teal-50/80 text-teal-800 dark:border-teal-800 dark:bg-teal-950/60 dark:text-teal-200',
  },
  ai_suggestion: {
    label: 'AI Suggestion',
    icon: Sparkles,
    cls: 'border-violet-200 bg-violet-50/80 text-violet-800 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200',
  },
};

export function ProvenanceBadge({ kind }: { kind: ProvenanceKind }) {
  const cfg = PROVENANCE_CONFIG[kind];
  const Icon = cfg.icon;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 ${cfg.cls}`}
      title={`Source provenance: ${cfg.label}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{cfg.label}</span>
    </span>
  );
}

export function StatusStamp({ status, label }: { status: CheckStatus | 'clear' | 'tight' | 'clash'; label?: string }) {
  const mapped: CheckStatus =
    status === 'clear' ? 'pass' : status === 'tight' ? 'warn' : status === 'clash' ? 'fail' : status;

  if (mapped === 'pass') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 whitespace-nowrap shrink-0">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        <span>{label || 'Pass'}</span>
      </span>
    );
  }
  if (mapped === 'warn') {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 whitespace-nowrap shrink-0">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{label || 'Caution'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[11px] font-semibold text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300 whitespace-nowrap shrink-0">
      <XCircle className="w-3 h-3 shrink-0" />
      <span>{label || 'Fail'}</span>
    </span>
  );
}

export function WhatThisMeans({
  explanation,
  assumptions,
  formula,
}: {
  explanation: string;
  assumptions?: string[];
  formula?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:text-blue-800 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" />
        <span>What this means</span>
        {open ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
      </button>
      {open && (
        <div className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50 dark:bg-slate-900/70 rounded p-2.5 border border-slate-200 dark:border-slate-800">
          <p>{explanation}</p>
          {formula && (
            <p className="font-mono text-[11px] text-slate-700 dark:text-slate-200">
              Formula: {formula}
            </p>
          )}
          {assumptions && assumptions.length > 0 && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              <span className="font-medium text-slate-600 dark:text-slate-300">Assumptions: </span>
              {assumptions.join(' · ')}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
