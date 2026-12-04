import type {
  EngineeringProject,
  FullEvaluationBundle,
  WorkflowStageState,
} from '../../shared/types.ts';
import { buildBimCoordinationReport } from './bimService.ts';
import { buildCadAssembly } from './cadKernelService.ts';
import { runDeterministicCalculations } from './calculationsService.ts';
import { runDfmChecks } from './dfmService.ts';
import { runInterferenceCheck } from './interferenceService.ts';
import { getMaterialById } from './materialLibraryService.ts';
import { runSimulation } from './simulationService.ts';
import { runStandardsCompliance } from './standardsAndRevisionService.ts';
import { getTemplateById } from './templateRegistryService.ts';

export function buildWorkflowTracker(bundle: Omit<FullEvaluationBundle, 'workflow'>): WorkflowStageState[] {
  const hasCalcIssues = bundle.overallCalcStatus !== 'pass' || bundle.interference.clashCount > 0;
  const hasSimIssues = bundle.simulation.status !== 'pass';
  const hasDfmIssues = bundle.dfm.overallStatus === 'fail' || bundle.standards.some((s) => s.status === 'fail');

  return [
    {
      id: 'setup',
      label: 'Setup & Specs',
      shortDesc: 'Template, material & target safety factor',
      completed: Boolean(bundle.project.templateId && bundle.project.materialId),
      hasWarnings: false,
      nextActionHint: `Using ${bundle.template.name} in ${bundle.material.name}.`,
    },
    {
      id: 'sketch',
      label: 'Sketch & Parameters',
      shortDesc: '2D profile, 3D assembly & parametric dimensions',
      completed: bundle.cad.parts.length > 0 && bundle.interference.clashCount === 0,
      hasWarnings: bundle.interference.clashCount > 0 || bundle.interference.tightCount > 0,
      nextActionHint:
        bundle.interference.clashCount > 0
          ? 'Resolve 3D interference clash highlighted in viewport.'
          : 'Adjust dimensions or inspect 2D sketch constraints.',
    },
    {
      id: 'calculations',
      label: 'Calculations & Checks',
      shortDesc: 'Deterministic stress, deflection & clearance',
      completed: bundle.overallCalcStatus === 'pass' && bundle.interference.clashCount === 0,
      hasWarnings: hasCalcIssues,
      nextActionHint: hasCalcIssues
        ? 'Review failing/warning safety factor or clearance check.'
        : 'All deterministic checks meet target safety margins.',
    },
    {
      id: 'simulation',
      label: 'Simulation & Alternatives',
      shortDesc: '21-node FEA, modal, optimizer & A/B compare',
      completed: bundle.simulation.status === 'pass',
      hasWarnings: hasSimIssues,
      nextActionHint: hasSimIssues
        ? 'Run the Mass Optimizer or compare a stiffer material alternative.'
        : 'Simulation converged within limits; save an alternative if needed.',
    },
    {
      id: 'manufacturing',
      label: 'Manufacturing & Standards',
      shortDesc: 'DFM rules, codes & BIM coordination',
      completed: !hasDfmIssues,
      hasWarnings: bundle.dfm.overallStatus === 'warn' || hasDfmIssues,
      nextActionHint: hasDfmIssues
        ? 'Fix manufacturing DFM or standards blocker before release.'
        : 'DFM & standards verified for production.',
    },
    {
      id: 'export',
      label: 'Export & Revision',
      shortDesc: 'STEP/IGES/GLB/IFC exports, snapshots & AI review',
      completed: bundle.project.activeRevision >= 1 && !hasCalcIssues && !hasDfmIssues,
      hasWarnings: hasCalcIssues || hasDfmIssues,
      nextActionHint: 'Commit a named revision snapshot and export CAD/IFC deliverables.',
    },
  ];
}

export function evaluateProjectBundle(project: EngineeringProject): FullEvaluationBundle {
  const template = getTemplateById(project.templateId);
  const material = getMaterialById(project.materialId);
  const cad = buildCadAssembly(project.templateId, project.params, material);
  const { calculations, overallStatus: overallCalcStatus } = runDeterministicCalculations(
    project.templateId,
    project.params,
    material,
    project.specs
  );
  const interference = runInterferenceCheck(project.templateId, cad.parts, project.params);
  const simulation = runSimulation(project.templateId, project.params, material, project.specs);
  const dfm = runDfmChecks(project.templateId, project.params, material, project.specs);
  const standards = runStandardsCompliance(
    project.discipline,
    calculations,
    interference,
    dfm,
    material,
    project.specs
  );
  const bim = buildBimCoordinationReport(
    project.name,
    project.templateId,
    project.params,
    cad,
    interference,
    project.specs
  );

  const partial = {
    project,
    template,
    material,
    cad,
    calculations,
    overallCalcStatus,
    interference,
    simulation,
    dfm,
    standards,
    bim,
  };

  return {
    ...partial,
    workflow: buildWorkflowTracker(partial),
  };
}
