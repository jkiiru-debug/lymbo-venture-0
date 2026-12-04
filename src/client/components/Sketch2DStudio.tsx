import React from 'react';
import { Layers, PlayCircle } from 'lucide-react';
import type { CadAssemblyModel } from '../../shared/types.ts';
import { useStudioStore } from '../store/studioStore.ts';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';

export function Sketch2DStudio({ cad }: { cad: CadAssemblyModel }) {
  const timelineStep = useStudioStore((s) => s.timelineStep);
  const setTimelineStep = useStudioStore((s) => s.setTimelineStep);
  const setSelectedPartId = useStudioStore((s) => s.setSelectedPartId);

  const { widthMm, heightMm, viewTitle, entities, constraintsSummary } = cad.sketch2D;

  // Compute SVG viewBox encompassing all entities cleanly
  let minX = -widthMm / 2;
  let maxX = widthMm / 2;
  let minY = -heightMm / 2;
  let maxY = heightMm / 2;

  for (const e of entities) {
    minX = Math.min(minX, e.x1 - (e.r || 0));
    maxX = Math.max(maxX, e.x1 + (e.r || 0));
    minY = Math.min(minY, e.y1 - (e.r || 0));
    maxY = Math.max(maxY, e.y1 + (e.r || 0));
    if (e.x2 !== undefined) {
      minX = Math.min(minX, e.x2);
      maxX = Math.max(maxX, e.x2);
    }
    if (e.y2 !== undefined) {
      minY = Math.min(minY, e.y2);
      maxY = Math.max(maxY, e.y2);
    }
    if (e.points) {
      for (const [px, py] of e.points) {
        minX = Math.min(minX, px);
        maxX = Math.max(maxX, px);
        minY = Math.min(minY, py);
        maxY = Math.max(maxY, py);
      }
    }
  }

  const pad = Math.max(maxX - minX, maxY - minY) * 0.16;
  const vbX = minX - pad;
  const vbY = minY - pad;
  const vbW = Math.max(20, maxX - minX + pad * 2);
  const vbH = Math.max(20, maxY - minY + pad * 2);
  const strokeW = Math.max(0.4, vbW * 0.005);
  const fontSize = Math.max(3, vbW * 0.032);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* 2D Parametric Sketch Canvas */}
      <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              2D Parametric Sketch Studio
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">{viewTitle}</p>
          </div>
          <ProvenanceBadge kind="cad_interference" />
        </div>

        <div className="rounded border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-2">
          <svg
            viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
            className="w-full h-[230px]"
            role="img"
            aria-label={viewTitle}
          >
            <defs>
              <pattern id="kinetixSketchGrid" width={vbW / 12} height={vbW / 12} patternUnits="userSpaceOnUse">
                <path
                  d={`M ${vbW / 12} 0 L 0 0 0 ${vbW / 12}`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={strokeW * 0.35}
                  className="text-slate-200 dark:text-slate-800"
                />
              </pattern>
            </defs>
            <rect x={vbX} y={vbY} width={vbW} height={vbH} fill="url(#kinetixSketchGrid)" />

            {/* Flip Y upward for engineering coordinates */}
            <g transform={`translate(0, ${minY + maxY}) scale(1, -1)`}>
              {entities.map((ent) => {
                if (ent.type === 'rect' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  const rx = Math.min(ent.x1, ent.x2);
                  const ry = Math.min(ent.y1, ent.y2);
                  const rw = Math.abs(ent.x2 - ent.x1);
                  const rh = Math.abs(ent.y2 - ent.y1);
                  return (
                    <rect
                      key={ent.id}
                      x={rx}
                      y={ry}
                      width={rw}
                      height={rh}
                      fill="rgba(29, 78, 216, 0.08)"
                      stroke="#1D4ED8"
                      strokeWidth={strokeW}
                    />
                  );
                }
                if (ent.type === 'circle' && ent.r !== undefined) {
                  return (
                    <circle
                      key={ent.id}
                      cx={ent.x1}
                      cy={ent.y1}
                      r={ent.r}
                      fill="rgba(14, 165, 233, 0.08)"
                      stroke="#0284C7"
                      strokeWidth={strokeW}
                    />
                  );
                }
                if (ent.type === 'polygon' && ent.points) {
                  const pts = ent.points.map((p) => p.join(',')).join(' ');
                  return (
                    <polygon
                      key={ent.id}
                      points={pts}
                      fill="rgba(217, 119, 6, 0.12)"
                      stroke="#D97706"
                      strokeWidth={strokeW}
                    />
                  );
                }
                if (ent.type === 'centerline' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  return (
                    <line
                      key={ent.id}
                      x1={ent.x1}
                      y1={ent.y1}
                      x2={ent.x2}
                      y2={ent.y2}
                      stroke="#94A3B8"
                      strokeWidth={strokeW * 0.7}
                      strokeDasharray={`${strokeW * 4} ${strokeW * 2}`}
                    />
                  );
                }
                if (ent.type === 'dimension' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  return (
                    <line
                      key={ent.id}
                      x1={ent.x1}
                      y1={ent.y1}
                      x2={ent.x2}
                      y2={ent.y2}
                      stroke="#0F766E"
                      strokeWidth={strokeW * 0.75}
                    />
                  );
                }
                if (ent.type === 'line' && ent.x2 !== undefined && ent.y2 !== undefined) {
                  return (
                    <line
                      key={ent.id}
                      x1={ent.x1}
                      y1={ent.y1}
                      x2={ent.x2}
                      y2={ent.y2}
                      stroke="#1D4ED8"
                      strokeWidth={strokeW}
                    />
                  );
                }
                return null;
              })}
            </g>

            {/* Dimension labels upright */}
            {entities
              .filter((e) => e.label)
              .slice(0, 4)
              .map((ent, idx) => (
                <text
                  key={`lbl_${ent.id}`}
                  x={vbX + pad * 0.4}
                  y={vbY + pad * 0.55 + idx * fontSize * 1.35}
                  fontSize={fontSize}
                  fontFamily="JetBrains Mono, monospace"
                  className="fill-slate-700 dark:fill-slate-300"
                >
                  {ent.label} {ent.constraint ? `[${ent.constraint}]` : ''}
                </text>
              ))}
          </svg>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
          <span className="font-medium text-slate-800 dark:text-slate-100">Active Constraints:</span>
          {constraintsSummary.map((c, i) => (
            <React.Fragment key={c}>
              {i > 0 && <span aria-hidden="true">·</span>}
              <span>{c}</span>
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* Parametric Feature Tree */}
      <div className="lg:col-span-5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Parametric Feature Tree
            </h3>
          </div>
          {timelineStep > 0 && (
            <button
              type="button"
              onClick={() => setTimelineStep(0)}
              className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
            >
              Show All
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          {cad.featureTree.map((feat) => {
            const active = timelineStep === feat.step;
            return (
              <button
                key={feat.id}
                type="button"
                onClick={() => {
                  setTimelineStep(active ? 0 : feat.step);
                  if (feat.affectedPartIds[0]) {
                    setSelectedPartId(feat.affectedPartIds[0]);
                  }
                }}
                className={`w-full text-left rounded-md border px-3 py-2 transition-colors flex items-start justify-between gap-2 ${
                  active
                    ? 'border-blue-500 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/50'
                    : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {feat.step}. {feat.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                    {feat.kind} · {feat.summary}
                  </div>
                </div>
                <PlayCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
