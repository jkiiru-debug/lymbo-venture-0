import React, { useMemo, useState } from 'react';
import { Box, Sliders } from 'lucide-react';
import type {
  FullEvaluationBundle,
  MaterialSpec,
  ProjectSpecs,
} from '../../shared/types.ts';
import { useStudioStore } from '../store/studioStore.ts';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';

export function SetupSpecsPanel({
  bundle,
  materials,
  onUpdateProject,
}: {
  bundle: FullEvaluationBundle;
  materials: MaterialSpec[];
  onUpdateProject: (patch: { materialId?: string; specs?: ProjectSpecs; name?: string }) => void;
}) {
  const { project, material } = bundle;
  const [nameDraft, setNameDraft] = useState(project.name);

  const filteredMaterials = useMemo(() => {
    const match = materials.filter((m) => m.disciplines.includes(project.discipline));
    return match.length ? match : materials;
  }, [materials, project.discipline]);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Project Setup &amp; Design Specifications
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {bundle.template.summary}
            </p>
          </div>
          <ProvenanceBadge kind="standards_table" />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Project Name
            </label>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  if (nameDraft.trim() && nameDraft.trim() !== project.name) {
                    onUpdateProject({ name: nameDraft.trim() });
                  }
                }}
                className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Engineering Material
            </label>
            <select
              value={project.materialId}
              onChange={(e) => onUpdateProject({ materialId: e.target.value })}
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              {filteredMaterials.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} (Sy={m.yieldStrengthMPa} MPa)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Manufacturing Process
            </label>
            <select
              value={project.specs.manufacturingProcess}
              onChange={(e) =>
                onUpdateProject({
                  specs: {
                    ...project.specs,
                    manufacturingProcess: e.target.value as ProjectSpecs['manufacturingProcess'],
                  },
                })
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="cnc_milling">CNC Milling / Turning</option>
              <option value="sheet_metal">Sheet Metal Fabrication</option>
              <option value="injection_molding">Injection Molding</option>
              <option value="fdm_3d_print">FDM / SLA 3D Printing</option>
              <option value="structural_steel">Structural Steel Fabrication</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Target Safety Factor (SF)
            </label>
            <input
              type="number"
              min={1.1}
              max={6.0}
              step={0.1}
              value={project.specs.targetSafetyFactor}
              onChange={(e) =>
                onUpdateProject({
                  specs: { ...project.specs, targetSafetyFactor: Number(e.target.value) || 1.5 },
                })
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Max Allowable Deflection (mm)
            </label>
            <input
              type="number"
              min={0.05}
              max={100}
              step={0.1}
              value={project.specs.maxDeflectionMm}
              onChange={(e) =>
                onUpdateProject({
                  specs: { ...project.specs, maxDeflectionMm: Number(e.target.value) || 0.5 },
                })
              }
              className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono tabular-nums"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
              Operating Temp (°C) &amp; Service
            </label>
            <div className="flex gap-2">
              <input
                type="number"
                min={-40}
                max={500}
                step={5}
                value={project.specs.operatingTempC}
                onChange={(e) =>
                  onUpdateProject({
                    specs: { ...project.specs, operatingTempC: Number(e.target.value) || 20 },
                  })
                }
                className="w-24 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs font-mono tabular-nums"
              />
              <select
                value={project.specs.environment}
                onChange={(e) =>
                  onUpdateProject({
                    specs: { ...project.specs, environment: e.target.value as ProjectSpecs['environment'] },
                  })
                }
                className="flex-1 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
              >
                <option value="indoor_dry">Indoor Dry</option>
                <option value="outdoor_corrosive">Outdoor / Corrosive</option>
                <option value="elevated_temp">Elevated Temp</option>
                <option value="cleanroom">Cleanroom</option>
              </select>
            </div>
          </div>
        </div>

        {/* Verified Material Datasheet Strip */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
          <div>
            <div className="text-slate-500 dark:text-slate-400">Yield Strength</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {material.yieldStrengthMPa} MPa
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Young&apos;s Modulus</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {material.youngsModulusGPa} GPa
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Density</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {material.densityKgM3} kg/m³
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Max Service Temp</div>
            <div className="font-mono font-semibold tabular-nums text-slate-900 dark:text-slate-100">
              {material.maxServiceTempC} °C
            </div>
          </div>
          <div>
            <div className="text-slate-500 dark:text-slate-400">Reference</div>
            <div className="font-medium text-slate-800 dark:text-slate-200 truncate">{material.standardRef}</div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ParametersAndAssembliesPanel({
  bundle,
  onUpdateParams,
}: {
  bundle: FullEvaluationBundle;
  onUpdateParams: (nextParams: Record<string, number>) => void;
}) {
  const { project, template, cad } = bundle;
  const selectedPartId = useStudioStore((s) => s.selectedPartId);
  const setSelectedPartId = useStudioStore((s) => s.setSelectedPartId);
  const [groupFilter, setGroupFilter] = useState<'all' | 'geometry' | 'loads' | 'tolerances' | 'manufacturing'>('all');

  const visibleParams = template.parameters.filter((p) => groupFilter === 'all' || p.group === groupFilter);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      {/* Parametric Controls */}
      <div className="lg:col-span-7 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-blue-600" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Parametric Dimensions &amp; Loads
            </h3>
          </div>
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-md">
            {(['all', 'geometry', 'loads', 'tolerances'] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGroupFilter(g)}
                className={`px-2 py-1 text-[11px] font-medium rounded capitalize transition-colors ${
                  groupFilter === g
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {visibleParams.map((pDef) => {
            const val = project.params[pDef.key] ?? pDef.defaultValue;
            return (
              <div
                key={pDef.key}
                className="rounded-md border border-slate-200 dark:border-slate-800 p-2.5 bg-slate-50/50 dark:bg-slate-950/50"
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="text-xs font-medium text-slate-800 dark:text-slate-200">
                    {pDef.label}
                  </label>
                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={pDef.min}
                      max={pDef.max}
                      step={pDef.step}
                      value={val}
                      onChange={(e) => {
                        const n = Number(e.target.value);
                        if (Number.isFinite(n)) {
                          onUpdateParams({ ...project.params, [pDef.key]: n });
                        }
                      }}
                      className="w-20 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-0.5 text-right text-xs font-mono tabular-nums"
                    />
                    <span className="text-[11px] font-mono text-slate-500 w-9">{pDef.unit}</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={pDef.min}
                  max={pDef.max}
                  step={pDef.step}
                  value={Math.min(pDef.max, Math.max(pDef.min, val))}
                  onChange={(e) => onUpdateParams({ ...project.params, [pDef.key]: Number(e.target.value) })}
                  className="w-full accent-blue-600"
                />
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 leading-snug">
                  {pDef.description}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Assembly BOM & Mass Properties */}
      <div className="lg:col-span-5 space-y-4">
        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2">
              <Box className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Mass Properties &amp; Bounding Box
              </h3>
            </div>
            <ProvenanceBadge kind="cad_interference" />
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
              <div className="text-slate-500 dark:text-slate-400">Assembly Mass</div>
              <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {cad.massProperties.massKg} kg
              </div>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
              <div className="text-slate-500 dark:text-slate-400">Est. Raw Material</div>
              <div className="text-base font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                ${cad.massProperties.estimatedMaterialCostUsd.toFixed(2)}
              </div>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
              <div className="text-slate-500 dark:text-slate-400">Volume / Surface</div>
              <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                {cad.massProperties.volumeCm3} cm³ · {cad.massProperties.surfaceAreaCm2} cm²
              </div>
            </div>
            <div className="rounded border border-slate-200 dark:border-slate-800 p-2">
              <div className="text-slate-500 dark:text-slate-400">Center of Mass (mm)</div>
              <div className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                ({cad.massProperties.centerOfMassMm.join(', ')})
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
            Assembly Components ({cad.parts.length})
          </h3>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
            {cad.parts.map((part) => {
              const selected = selectedPartId === part.id;
              return (
                <button
                  key={part.id}
                  type="button"
                  onClick={() => setSelectedPartId(selected ? null : part.id)}
                  className={`w-full text-left py-2 px-2 flex items-center justify-between gap-2 text-xs transition-colors ${
                    selected
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-100'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-medium truncate">{part.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 capitalize">
                      {part.role} · {part.shape.replace('_', ' ')}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                    {part.dimensionsMm.map((n) => Math.round(n * 10) / 10).join('×')} mm
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
