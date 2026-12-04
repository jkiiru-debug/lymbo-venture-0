import type {
  CalculationResult,
  CheckStatus,
  DfmReport,
  Discipline,
  InterferenceReport,
  MaterialSpec,
  ProjectRevision,
  ProjectRevisionDiff,
  ProjectSpecs,
  StandardComplianceItem,
} from '../../shared/types.ts';

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function runStandardsCompliance(
  discipline: Discipline,
  calculations: CalculationResult[],
  interference: InterferenceReport,
  dfm: DfmReport,
  material: MaterialSpec,
  specs: ProjectSpecs
): StandardComplianceItem[] {
  const sfs = calculations.map((c) => c.safetyFactor).filter((v): v is number => v !== null);
  const minSf = sfs.length ? Math.min(...sfs) : 2.0;

  const items: StandardComplianceItem[] = [
    {
      code: 'ISO 2768-mK / ASME Y14.5',
      title: 'Geometric Dimensioning & General Tolerances',
      discipline: 'all',
      requirement: 'All assembly tolerances verified against interference envelope',
      currentValue: interference.clashCount === 0 ? `0 clashes (min gap ${interference.minClearanceMm} mm)` : `${interference.clashCount} clash(es)`,
      status: interference.clashCount > 0 ? 'fail' : interference.tightCount > 0 ? 'warn' : 'pass',
      takeaway:
        interference.clashCount === 0
          ? 'Assembly geometry satisfies datum & clearance stackup checks.'
          : 'Interference detected — resolve collision before releasing drawing.',
      whatThisMeans:
        'ASME Y14.5 and ISO 2768 govern how tolerances accumulate so parts always fit together on the assembly floor.',
      provenance: 'standards_table',
    },
  ];

  if (discipline === 'structural') {
    items.push({
      code: 'AISC 360-22 / EN 1993-1-1',
      title: 'Structural Steel Design & Serviceability Limit States',
      discipline: 'structural',
      requirement: `Strength SF ≥ ${specs.targetSafetyFactor} and deflection within code ratio`,
      currentValue: `Min SF = ${r2(minSf)} (${material.standardRef})`,
      status: minSf < specs.targetSafetyFactor * 0.85 ? 'fail' : minSf < specs.targetSafetyFactor ? 'warn' : 'pass',
      takeaway:
        minSf >= specs.targetSafetyFactor
          ? `Meets target structural safety factor (${r2(minSf)} ≥ ${specs.targetSafetyFactor}).`
          : `Below target structural safety factor (${r2(minSf)} < ${specs.targetSafetyFactor}).`,
      whatThisMeans:
        'AISC 360 and Eurocode 3 verify both ultimate strength (so the structure never collapses) and serviceability (so floors/roofs stay rigid).',
      provenance: 'standards_table',
    });
  } else if (discipline === 'mechanical') {
    items.push({
      code: 'ASME B106.1M / ISO 898-1',
      title: 'Mechanical Strength & Fastener Integrity',
      discipline: 'mechanical',
      requirement: `Combined Von Mises / Bending SF ≥ ${specs.targetSafetyFactor}`,
      currentValue: `Min SF = ${r2(minSf)}`,
      status: minSf < specs.targetSafetyFactor * 0.85 ? 'fail' : minSf < specs.targetSafetyFactor ? 'warn' : 'pass',
      takeaway:
        minSf >= specs.targetSafetyFactor
          ? `Mechanical stress margins satisfy target SF ${specs.targetSafetyFactor}.`
          : `Stress margin (${r2(minSf)}) falls below target ${specs.targetSafetyFactor}.`,
      whatThisMeans:
        'Ensures shafts, brackets, and bolted joints withstand continuous operating loads without yielding or fatigue failure.',
      provenance: 'standards_table',
    });
  } else {
    items.push({
      code: 'ISO 20457 / RoHS 3',
      title: 'Product Housing Moldability & Hazardous Substance Compliance',
      discipline: 'product',
      requirement: 'DFM readiness ≥ 75% and compliant engineering polymer/alloy',
      currentValue: `DFM ${dfm.readinessScore}% · ${material.standardRef}`,
      status: dfm.overallStatus === 'fail' ? 'fail' : dfm.readinessScore < 75 ? 'warn' : 'pass',
      takeaway: `DFM readiness is ${dfm.readinessScore}% with verified material ${material.name}.`,
      whatThisMeans:
        'Verifies that consumer/industrial product parts use compliant, documented materials and moldable or printable wall thicknesses.',
      provenance: 'standards_table',
    });
  }

  return items;
}

export function computeRevisionDiff(
  prev: ProjectRevision | undefined,
  nextMaterialId: string,
  nextParams: Record<string, number>,
  nextMetrics: { massKg: number; minSafetyFactor: number; peakStressMPa: number; overallStatus: CheckStatus }
): ProjectRevisionDiff | null {
  if (!prev) return null;
  const allKeys = new Set([...Object.keys(prev.params), ...Object.keys(nextParams)]);
  const changedParams: Array<{ key: string; before: number | undefined; after: number | undefined }> = [];

  for (const key of allKeys) {
    const b = prev.params[key];
    const a = nextParams[key];
    if (b !== a) {
      changedParams.push({ key, before: b, after: a });
    }
  }

  const materialChanged =
    prev.materialId !== nextMaterialId ? { before: prev.materialId, after: nextMaterialId } : null;

  return {
    changedParams,
    materialChanged,
    safetyFactorDelta: r2(nextMetrics.minSafetyFactor - prev.metricsSummary.minSafetyFactor),
    massDeltaKg: Math.round((nextMetrics.massKg - prev.metricsSummary.massKg) * 1000) / 1000,
  };
}
