import type {
  BimCoordinationReport,
  CadAssemblyModel,
  InterferenceReport,
  ProjectSpecs,
} from '../../shared/types.ts';

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildBimCoordinationReport(
  projectName: string,
  templateId: string,
  params: Record<string, number>,
  cad: CadAssemblyModel,
  interference: InterferenceReport,
  specs: ProjectSpecs
): BimCoordinationReport {
  const span = Number(params.spanMm ?? params.bayWidthMm ?? params.lengthMm ?? 5000);
  const height = Number(params.eaveHeightMm ?? params.trussDepthMm ?? params.depthMm ?? 3000);

  const gravKn =
    templateId === 'struct_wide_flange_beam'
      ? Number(params.distLoadKnM ?? 18) * (span / 1000) + Number(params.pointLoadKn ?? 22)
      : templateId === 'struct_pratt_truss'
        ? Number(params.roofLoadKn ?? 120)
        : templateId === 'struct_portal_frame'
          ? Number(params.gravityLoadKn ?? 75)
          : (Number(params.loadN ?? 1800) / 1000) * 1.6;

  const windKn = Number(params.windLoadKn ?? 0);
  // ASCE 7 / Eurocode ULS factored combination: 1.2D + 1.6L + 0.5W (approximated split 40% D / 60% L)
  const factoredTotalKn = gravKn * (0.4 * 1.2 + 0.6 * 1.6) + windKn * 0.5;
  const reactionEachKn = factoredTotalKn / 2;
  const horizEachKn = windKn / 2;
  const baseMomentKnm = templateId === 'struct_portal_frame' ? r2(horizEachKn * (height / 1000) * 0.5) : 0;

  return {
    projectCode: `IFC4-${templateId.toUpperCase().slice(0, 12)}`,
    gridAxes: ['Grid A (X=0)', `Grid B (X=${r2(span / 1000)} m)`, 'Grid 1 (Z=0)'],
    elevationLevelsMm: [0, Math.round(height)],
    governingLoadCombo: windKn > 0 ? 'ULS 1.2D + 1.6L + 0.5W (ASCE 7 / EN 1990)' : 'ULS 1.2D + 1.6L (Gravity Governing)',
    supportReactionsKn: [
      { supportId: 'Support Grid A-1', verticalKn: r2(reactionEachKn), horizontalKn: r2(horizEachKn), momentKnm: baseMomentKnm },
      { supportId: 'Support Grid B-1', verticalKn: r2(reactionEachKn), horizontalKn: r2(horizEachKn), momentKnm: baseMomentKnm },
    ],
    clashCount: interference.clashCount,
    ifcEntityCount: cad.parts.length + 5,
    status: interference.clashCount > 0 ? 'fail' : specs.targetSafetyFactor < 1.5 ? 'warn' : 'pass',
    takeaway: `Factored support reactions: ${r2(reactionEachKn)} kN vertical per pedestal · ${interference.clashCount} BIM clashes.`,
    whatThisMeans:
      'BIM/Structural coordination maps your assembly onto building grid lines, calculates factored foundation reactions for civil/anchor design, and prepares IFC4 entities for Revit/Tekla.',
    provenance: 'standards_table',
  };
}
