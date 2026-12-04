import { describe, expect, it } from 'vitest';
import {
  buildCadAssembly,
  generateGlbBinary,
  generateIfcExport,
  generateIgesExport,
  generateStepExport,
} from '../src/server/services/cadKernelService.ts';
import { runDeterministicCalculations } from '../src/server/services/calculationsService.ts';
import { runDfmChecks } from '../src/server/services/dfmService.ts';
import { runInterferenceCheck } from '../src/server/services/interferenceService.ts';
import { getMaterialById } from '../src/server/services/materialLibraryService.ts';
import { parseEngineeringDocument } from '../src/server/services/researchService.ts';
import { runDeterministicOptimizer, runSimulation } from '../src/server/services/simulationService.ts';
import { computeRevisionDiff } from '../src/server/services/standardsAndRevisionService.ts';
import { getDefaultParamsForTemplate, getTemplateById } from '../src/server/services/templateRegistryService.ts';

describe('Kinetix Deterministic Engineering Engine', () => {
  it('computes cantilever bracket stress, deflection, and mass properties accurately', () => {
    const tpl = getTemplateById('mech_gusset_bracket');
    const params = getDefaultParamsForTemplate(tpl);
    const mat = getMaterialById('al_6061_t6');
    const cad = buildCadAssembly(tpl.id, params, mat);
    const { calculations } = runDeterministicCalculations(tpl.id, params, mat, tpl.defaultSpecs);

    expect(cad.parts.length).toBeGreaterThanOrEqual(5);
    expect(cad.massProperties.massKg).toBeGreaterThan(0);
    expect(cad.massProperties.provenance).toBe('cad_interference');

    const bend = calculations.find((c) => c.id === 'calc_bending_stress');
    expect(bend).toBeDefined();
    expect(bend?.provenance).toBe('deterministic_calc');
    expect(bend?.unit).toBe('MPa');
    expect(bend?.safetyFactor).toBeGreaterThan(1.0);
    expect(bend?.whatThisMeans.length).toBeGreaterThan(20);
  });

  it('detects 3D interference clash when gimbal payload exceeds yoke span', () => {
    const tpl = getTemplateById('prod_gimbal_mount');
    const params = { ...getDefaultParamsForTemplate(tpl), yokeSpanMm: 90, payloadWidthMm: 110 };
    const mat = getMaterialById('al_5052_h32');
    const cad = buildCadAssembly(tpl.id, params, mat);
    const report = runInterferenceCheck(tpl.id, cad.parts, params);

    expect(report.overallStatus).toBe('fail');
    expect(report.clashCount).toBe(1);
    expect(report.highlightedPartIds).toContain('part_payload');
    expect(report.provenance).toBe('cad_interference');
  });

  it('runs 21-node simulation and bounded mass optimizer deterministically', () => {
    const tpl = getTemplateById('struct_wide_flange_beam');
    const params = getDefaultParamsForTemplate(tpl);
    const mat = getMaterialById('astm_a992');
    const sim = runSimulation(tpl.id, params, mat, tpl.defaultSpecs);
    const opt = runDeterministicOptimizer(tpl, params, mat, tpl.defaultSpecs);

    expect(sim.stations).toHaveLength(21);
    expect(sim.firstNaturalFreqHz).toBeGreaterThan(0);
    expect(sim.provenance).toBe('simulation');
    expect(opt.iterationsEvaluated).toBeGreaterThan(5);
    expect(opt.optimizedSafetyFactor).toBeGreaterThanOrEqual(tpl.defaultSpecs.targetSafetyFactor);
  });

  it('evaluates DFM rules and generates valid STEP, IGES, IFC, and binary GLB exports', () => {
    const tpl = getTemplateById('prod_snap_housing');
    const params = getDefaultParamsForTemplate(tpl);
    const mat = getMaterialById('abs_molded');
    const cad = buildCadAssembly(tpl.id, params, mat);
    const dfm = runDfmChecks(tpl.id, params, mat, tpl.defaultSpecs);

    expect(dfm.checks.length).toBeGreaterThan(0);
    expect(dfm.readinessScore).toBeGreaterThan(50);

    const step = generateStepExport('Test Housing', cad, mat);
    const iges = generateIgesExport('Test Housing', cad);
    const ifc = generateIfcExport('Test Housing', cad, mat);
    const glb = generateGlbBinary(cad);

    expect(step.startsWith('ISO-10303-21;')).toBe(true);
    expect(iges).toContain('S      1G      2');
    expect(ifc).toContain('IFCPROJECT');
    expect(glb.readUInt32LE(0)).toBe(0x46546c67); // 'glTF' magic
  });

  it('parses uploaded spec documents and computes revision diffs accurately', () => {
    const parsed = parseEngineeringDocument(
      'Pump Mount Spec',
      'Material: 6061-T6\nMax Tip Load: 2400 N\nTarget SF: 2.5\nStandard: ASME Y14.5'
    );
    expect(parsed.extractedSpecs.length).toBeGreaterThanOrEqual(3);

    const diff = computeRevisionDiff(
      {
        id: 'rev_1',
        projectId: 'prj_1',
        version: 1,
        summary: 'Init',
        authorName: 'Eng',
        materialId: 'al_6061_t6',
        params: { thicknessMm: 8, loadN: 1800 },
        metricsSummary: { massKg: 0.4, minSafetyFactor: 2.1, peakStressMPa: 130, overallStatus: 'pass' },
        diff: null,
        createdAt: new Date().toISOString(),
      },
      'al_7075_t6',
      { thicknessMm: 10, loadN: 1800 },
      { massKg: 0.5, minSafetyFactor: 3.4, peakStressMPa: 95, overallStatus: 'pass' }
    );

    expect(diff?.materialChanged).toEqual({ before: 'al_6061_t6', after: 'al_7075_t6' });
    expect(diff?.changedParams).toEqual([{ key: 'thicknessMm', before: 8, after: 10 }]);
    expect(diff?.safetyFactorDelta).toBeCloseTo(1.3, 2);
  });
});
