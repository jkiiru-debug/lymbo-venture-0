import type {
  CheckStatus,
  DfmCheckItem,
  DfmReport,
  MaterialSpec,
  ProjectSpecs,
} from '../../shared/types.ts';

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function runDfmChecks(
  templateId: string,
  params: Record<string, number>,
  material: MaterialSpec,
  specs: ProjectSpecs
): DfmReport {
  const checks: DfmCheckItem[] = [];
  const proc = specs.manufacturingProcess;

  const wall = Number(params.wallMm ?? params.thicknessMm ?? params.flangeThickMm ?? params.webThickMm ?? 4);
  const fillet = Number(params.filletRadiusMm ?? 3);
  const tol = Number(params.toleranceMm ?? 0.1);

  if (proc === 'cnc_milling') {
    checks.push({
      id: 'dfm_cnc_wall',
      ruleName: 'Minimum Machinable Wall Thickness',
      process: 'CNC Milling',
      measuredValue: `${r2(wall)} mm`,
      recommendedLimit: material.category === 'polymer' ? '≥ 1.5 mm' : '≥ 1.0 mm (≥ 2.0 mm preferred)',
      status: wall < 1.0 ? 'fail' : wall < 2.0 ? 'warn' : 'pass',
      takeaway: wall >= 2.0 ? `Wall (${r2(wall)} mm) resists tool chatter during milling.` : `Thin wall (${r2(wall)} mm) may vibrate during CNC finishing.`,
      whatThisMeans: 'Thin metal or plastic walls flex away from spinning endmills, causing poor surface finish or dimensional inaccuracy.',
      provenance: 'standards_table',
    });

    checks.push({
      id: 'dfm_cnc_fillet',
      ruleName: 'Internal Corner Radius vs Standard Endmill',
      process: 'CNC Milling',
      measuredValue: `R${r2(fillet)} mm`,
      recommendedLimit: '≥ 2.0 mm (fits Ø4 mm+ endmill)',
      status: fillet < 1.0 ? 'fail' : fillet < 2.0 ? 'warn' : 'pass',
      takeaway: fillet >= 2.0 ? `R${r2(fillet)} mm internal fillet allows standard rigid endmills.` : `Small R${r2(fillet)} mm corner forces fragile micro-endmills.`,
      whatThisMeans: 'Spinning round cutting tools cannot cut sharp 90° internal corners. Generous corner radii keep machining fast and inexpensive.',
      provenance: 'standards_table',
    });

    checks.push({
      id: 'dfm_cnc_tol',
      ruleName: 'Tolerance Cost Band (ISO 2768)',
      process: 'CNC Milling',
      measuredValue: `±${tol} mm`,
      recommendedLimit: '≥ ±0.05 mm for standard 3-axis CNC',
      status: tol < 0.015 ? 'warn' : 'pass',
      takeaway: tol >= 0.05 ? `±${tol} mm falls cleanly in standard CNC machining tier.` : `Tight ±${tol} mm tolerance requires grinding/reaming setup.`,
      whatThisMeans: 'Tighter tolerances exponentially increase inspection and setup time. Only tighten fits on critical bearing journals.',
      provenance: 'standards_table',
    });
  } else if (proc === 'injection_molding') {
    checks.push({
      id: 'dfm_mold_wall',
      ruleName: 'Nominal Mold Wall Range',
      process: 'Injection Molding',
      measuredValue: `${r2(wall)} mm`,
      recommendedLimit: '1.2 mm – 3.5 mm uniform wall',
      status: wall < 1.0 || wall > 4.5 ? 'fail' : wall < 1.2 || wall > 3.5 ? 'warn' : 'pass',
      takeaway:
        wall >= 1.2 && wall <= 3.5
          ? `Wall thickness (${r2(wall)} mm) flows evenly and cools without sink marks.`
          : `Wall (${r2(wall)} mm) risks short shots (<1.2 mm) or sink/warpage (>3.5 mm).`,
      whatThisMeans: 'Molten plastic cools from the outside inward. Overly thick walls shrink unevenly and leave visible sink depressions.',
      provenance: 'standards_table',
    });

    const undercut = Number(params.undercutMm ?? 0.8);
    checks.push({
      id: 'dfm_mold_undercut',
      ruleName: 'Snap Undercut / Side-Action Complexity',
      process: 'Injection Molding',
      measuredValue: `${r2(undercut)} mm`,
      recommendedLimit: '≤ 1.2 mm for bump-off or clean shutoff slot',
      status: undercut > 1.5 ? 'warn' : 'pass',
      takeaway: undercut <= 1.2 ? `Undercut (${r2(undercut)} mm) is moldable with standard pass-through core.` : `Deep undercut (${r2(undercut)} mm) requires mechanical mold lifters.`,
      whatThisMeans: 'Mold halves pull straight apart. Features overhanging the pull direction require expensive sliding lifters unless designed with core shutoffs.',
      provenance: 'standards_table',
    });
  } else if (proc === 'sheet_metal') {
    checks.push({
      id: 'dfm_sheet_gauge',
      ruleName: 'Sheet Thickness & Bend Radius',
      process: 'Sheet Metal',
      measuredValue: `${r2(wall)} mm`,
      recommendedLimit: '1.0 – 6.0 mm standard laser/press-brake stock',
      status: wall > 8.0 || wall < 0.8 ? 'warn' : 'pass',
      takeaway: `${r2(wall)} mm gauge is compatible with standard press-brake V-dies (min inside bend R ≥ ${r2(wall)} mm).`,
      whatThisMeans: 'Press-brake bending requires an inside radius at least equal to sheet thickness to prevent outer-surface cracking.',
      provenance: 'standards_table',
    });
  } else if (proc === 'fdm_3d_print') {
    const backlash = Number(params.backlashMm ?? tol);
    checks.push({
      id: 'dfm_print_clearance',
      ruleName: 'Print-in-Place Moving Clearance',
      process: 'FDM / SLA 3D Printing',
      measuredValue: `${r2(backlash)} mm`,
      recommendedLimit: '≥ 0.20 mm radial clearance (FDM)',
      status: backlash < 0.1 ? 'fail' : backlash < 0.2 ? 'warn' : 'pass',
      takeaway: backlash >= 0.2 ? `${r2(backlash)} mm radial clearance prevents fused gear teeth on FDM.` : `Clearance (${r2(backlash)} mm) risks teeth fusing together during printing.`,
      whatThisMeans: 'Extruded filament expands slightly as it cools. Moving assemblies need at least 0.2 mm gap so parts spin freely.',
      provenance: 'standards_table',
    });
    checks.push({
      id: 'dfm_print_wall',
      ruleName: 'Minimum Perimeter Wall (2× Nozzle Width)',
      process: 'FDM / SLA 3D Printing',
      measuredValue: `${r2(wall)} mm`,
      recommendedLimit: '≥ 1.2 mm (3 shells @ 0.4 mm nozzle)',
      status: wall < 0.8 ? 'fail' : wall < 1.2 ? 'warn' : 'pass',
      takeaway: `Wall (${r2(wall)} mm) prints cleanly with ≥ 3 perimeter shells.`,
      whatThisMeans: 'Standard 0.4 mm printer nozzles need walls at least 1.2 mm thick for solid perimeter bonding.',
      provenance: 'standards_table',
    });
  } else {
    // structural_steel
    const webT = Number(params.webThickMm ?? params.wallMm ?? 8);
    checks.push({
      id: 'dfm_steel_slenderness',
      ruleName: 'Minimum Structural Plate / Web Thickness',
      process: 'Structural Steel Fabrication',
      measuredValue: `${r2(webT)} mm`,
      recommendedLimit: '≥ 6.0 mm (AISC weldability & corrosion allowance)',
      status: webT < 4.5 ? 'fail' : webT < 6.0 ? 'warn' : 'pass',
      takeaway: webT >= 6.0 ? `${r2(webT)} mm plate thickness prevents weld burn-through.` : `Thin ${r2(webT)} mm web requires special low-heat welding procedures.`,
      whatThisMeans: 'Structural arc welding creates intense localized heat that can warp or burn through steel plates thinner than 6 mm.',
      provenance: 'standards_table',
    });
  }

  // Universal thermal suitability check
  checks.push({
    id: 'dfm_service_temp',
    ruleName: 'Material Service Temperature Margin',
    process: material.name,
    measuredValue: `${specs.operatingTempC} °C`,
    recommendedLimit: `≤ ${Math.round(material.maxServiceTempC * 0.85)} °C continuous`,
    status:
      specs.operatingTempC > material.maxServiceTempC
        ? 'fail'
        : specs.operatingTempC > material.maxServiceTempC * 0.85
          ? 'warn'
          : 'pass',
    takeaway: `Operating temp (${specs.operatingTempC} °C) vs ${material.name} max (${material.maxServiceTempC} °C).`,
    whatThisMeans: 'Polymers and some alloys soften rapidly near their continuous service temperature limit, reducing strength and stiffness.',
    provenance: 'standards_table',
  });

  // Environment / corrosion check
  const envWarn =
    specs.environment === 'outdoor_corrosive' &&
    (material.id === 'steel_1018' || material.id === 'steel_4140' || material.id === 'astm_a36');
  checks.push({
    id: 'dfm_environment',
    ruleName: 'Corrosion & Surface Finish Compatibility',
    process: specs.environment.replace('_', ' '),
    measuredValue: material.name,
    recommendedLimit: envWarn ? 'Requires hot-dip galvanizing or epoxy coat' : 'Naturally suited or standard finish',
    status: envWarn ? 'warn' : 'pass',
    takeaway: envWarn
      ? `Carbon steel in outdoor/corrosive service requires galvanizing or protective coating.`
      : `${material.name} is suitable for ${specs.environment.replace('_', ' ')} service.`,
    whatThisMeans: 'Uncoated carbon steel rusts rapidly outdoors, losing load-carrying thickness over time.',
    provenance: 'standards_table',
  });

  const passCount = checks.filter((c) => c.status === 'pass').length;
  const warnCount = checks.filter((c) => c.status === 'warn').length;
  const failCount = checks.filter((c) => c.status === 'fail').length;
  const readinessScore = Math.round(((passCount + warnCount * 0.5) / Math.max(1, checks.length)) * 100);
  const overallStatus: CheckStatus = failCount > 0 ? 'fail' : warnCount > 0 ? 'warn' : 'pass';

  return {
    process: checks[0]?.process || proc,
    readinessScore,
    overallStatus,
    checks,
    takeaway:
      failCount > 0
        ? `${failCount} manufacturing blocker found (${readinessScore}% DFM readiness).`
        : warnCount > 0
          ? `Manufacturable with ${warnCount} advisory notice (${readinessScore}% DFM readiness).`
          : `Ready for production (${readinessScore}% DFM readiness across all ${checks.length} rules).`,
    whatThisMeans:
      'Design for Manufacturability (DFM) checks ensure your CAD model can actually be machined, molded, printed, or welded reliably without expensive rework.',
    provenance: 'standards_table',
  };
}
