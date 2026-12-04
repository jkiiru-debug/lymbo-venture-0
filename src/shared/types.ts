export type Discipline = 'mechanical' | 'structural' | 'product';

export type WorkflowStageId =
  | 'setup'
  | 'sketch'
  | 'calculations'
  | 'simulation'
  | 'manufacturing'
  | 'export';

export type ProvenanceKind =
  | 'deterministic_calc'
  | 'cad_interference'
  | 'simulation'
  | 'standards_table'
  | 'uploaded_document'
  | 'web_research'
  | 'ai_suggestion';

export type CheckStatus = 'pass' | 'warn' | 'fail';

export interface MaterialSpec {
  id: string;
  name: string;
  category: 'metal' | 'structural' | 'polymer' | 'composite';
  disciplines: Discipline[];
  standardRef: string;
  densityKgM3: number;
  youngsModulusGPa: number;
  shearModulusGPa: number;
  poissonsRatio: number;
  yieldStrengthMPa: number;
  ultimateStrengthMPa: number;
  thermalExpansion1e6K: number;
  thermalConductivityWmK: number;
  maxServiceTempC: number;
  costPerKgUsd: number;
  colorHex: string;
  metalness: number;
  roughness: number;
  dfmNotes: string;
  provenance: ProvenanceKind;
}

export interface ParameterDef {
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  group: 'geometry' | 'loads' | 'tolerances' | 'manufacturing';
  description: string;
}

export interface ProjectSpecs {
  targetSafetyFactor: number;
  maxDeflectionMm: number;
  operatingTempC: number;
  manufacturingProcess: 'cnc_milling' | 'sheet_metal' | 'injection_molding' | 'fdm_3d_print' | 'structural_steel';
  environment: 'indoor_dry' | 'outdoor_corrosive' | 'elevated_temp' | 'cleanroom';
  designNotes: string;
}

export interface AssemblyPartTransform {
  id: string;
  name: string;
  role: 'primary' | 'secondary' | 'fastener' | 'mating';
  shape: 'box' | 'cylinder' | 'tube' | 'i_beam' | 'gusset' | 'gear' | 'housing_shell' | 'truss_member';
  dimensionsMm: [number, number, number]; // width/dia, height, depth/length
  positionMm: [number, number, number];
  rotationDeg: [number, number, number];
  explodeVectorMm: [number, number, number];
  featureStep: number; // 1..5 for design-history timeline playback
  materialId?: string;
  colorOverride?: string;
  opacity?: number;
  boreDiameterMm?: number;
  wallThicknessMm?: number;
  teethCount?: number;
}

export interface SketchEntity {
  id: string;
  type: 'rect' | 'circle' | 'line' | 'polygon' | 'dimension' | 'centerline';
  label?: string;
  x1: number;
  y1: number;
  x2?: number;
  y2?: number;
  r?: number;
  points?: Array<[number, number]>;
  constraint?: 'horizontal' | 'vertical' | 'symmetric' | 'concentric' | 'tangent' | 'fixed';
}

export interface FeatureNode {
  step: number;
  id: string;
  name: string;
  kind: 'sketch' | 'extrude' | 'revolve' | 'rib' | 'cut_hole' | 'fillet' | 'pattern' | 'assembly_mate';
  summary: string;
  affectedPartIds: string[];
}

export interface MassProperties {
  volumeCm3: number;
  surfaceAreaCm2: number;
  massKg: number;
  estimatedMaterialCostUsd: number;
  boundingBoxMm: {
    min: [number, number, number];
    max: [number, number, number];
    size: [number, number, number];
  };
  centerOfMassMm: [number, number, number];
  inertiaKgMm2: {
    ixx: number;
    iyy: number;
    izz: number;
  };
  provenance: ProvenanceKind;
}

export interface CadAssemblyModel {
  templateId: string;
  parts: AssemblyPartTransform[];
  sketch2D: {
    widthMm: number;
    heightMm: number;
    viewTitle: string;
    entities: SketchEntity[];
    constraintsSummary: string[];
  };
  featureTree: FeatureNode[];
  massProperties: MassProperties;
}

export interface TemplatePreset {
  id: string;
  name: string;
  discipline: Discipline;
  tagline: string;
  summary: string;
  defaultMaterialId: string;
  defaultSpecs: ProjectSpecs;
  parameters: ParameterDef[];
  applicableStandards: string[];
}

export interface CalculationResult {
  id: string;
  name: string;
  category: string;
  value: number;
  unit: string;
  limitValue: number;
  limitUnit: string;
  safetyFactor: number | null;
  targetSafetyFactor: number | null;
  marginPct: number;
  status: CheckStatus;
  formula: string;
  inputsSummary: string;
  assumptions: string[];
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface InterferencePair {
  id: string;
  partAId: string;
  partAName: string;
  partBId: string;
  partBName: string;
  clearanceMm: number;
  requiredClearanceMm: number;
  overlapVolumeMm3: number;
  status: 'clear' | 'tight' | 'clash';
  takeaway: string;
  whatThisMeans: string;
}

export interface InterferenceReport {
  overallStatus: CheckStatus;
  clashCount: number;
  tightCount: number;
  minClearanceMm: number;
  pairs: InterferencePair[];
  highlightedPartIds: string[];
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface SimulationStation {
  positionMm: number;
  shearN: number;
  momentNm: number;
  deflectionMm: number;
  vonMisesMPa: number;
  stressRatio: number;
}

export interface SimulationResult {
  solverName: string;
  nodeCount: number;
  peakVonMisesMPa: number;
  peakDeflectionMm: number;
  minSafetyFactor: number;
  firstNaturalFreqHz: number;
  secondNaturalFreqHz: number;
  thermalExpansionMm: number;
  status: CheckStatus;
  stations: SimulationStation[];
  assumptions: string[];
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface OptimizationResult {
  objective: string;
  baselineMassKg: number;
  optimizedMassKg: number;
  massSavingsPct: number;
  baselineSafetyFactor: number;
  optimizedSafetyFactor: number;
  optimizedParams: Record<string, number>;
  iterationsEvaluated: number;
  feasible: boolean;
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface DfmCheckItem {
  id: string;
  ruleName: string;
  process: string;
  measuredValue: string;
  recommendedLimit: string;
  status: CheckStatus;
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface DfmReport {
  process: string;
  readinessScore: number;
  overallStatus: CheckStatus;
  checks: DfmCheckItem[];
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface StandardComplianceItem {
  code: string;
  title: string;
  discipline: Discipline | 'all';
  requirement: string;
  currentValue: string;
  status: CheckStatus;
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface BimCoordinationReport {
  projectCode: string;
  gridAxes: string[];
  elevationLevelsMm: number[];
  governingLoadCombo: string;
  supportReactionsKn: Array<{ supportId: string; verticalKn: number; horizontalKn: number; momentKnm: number }>;
  clashCount: number;
  ifcEntityCount: number;
  status: CheckStatus;
  takeaway: string;
  whatThisMeans: string;
  provenance: ProvenanceKind;
}

export interface DesignAlternative {
  id: string;
  projectId: string;
  name: string;
  notes: string;
  materialId: string;
  materialName: string;
  params: Record<string, number>;
  metrics: {
    massKg: number;
    estimatedCostUsd: number;
    peakStressMPa: number;
    maxDeflectionMm: number;
    minSafetyFactor: number;
    dfmReadiness: number;
    overallStatus: CheckStatus;
  };
  createdAt: string;
}

export interface ProjectRevisionDiff {
  changedParams: Array<{ key: string; before: number | undefined; after: number | undefined }>;
  materialChanged: { before: string; after: string } | null;
  safetyFactorDelta: number | null;
  massDeltaKg: number | null;
}

export interface ProjectRevision {
  id: string;
  projectId: string;
  version: number;
  summary: string;
  authorName: string;
  materialId: string;
  params: Record<string, number>;
  metricsSummary: {
    massKg: number;
    minSafetyFactor: number;
    peakStressMPa: number;
    overallStatus: CheckStatus;
  };
  diff: ProjectRevisionDiff | null;
  createdAt: string;
}

export interface ResearchEntry {
  id: string;
  projectId: string;
  kind: 'document' | 'web';
  title: string;
  sourceUrl: string | null;
  content: string;
  extractedSpecs: Array<{ field: string; value: string; lineRef?: string }>;
  citations: Array<{ title: string; uri: string }>;
  provenance: ProvenanceKind;
  createdAt: string;
}

export interface AiAssistantReply {
  answer: string;
  citedRunSummary: {
    minSafetyFactor: number;
    peakStressMPa: number;
    massKg: number;
    overallStatus: CheckStatus;
  };
  guardrailNotice: string;
  modelUsed: string;
  provenance: 'ai_suggestion';
  createdAt: string;
}

export interface WorkflowStageState {
  id: WorkflowStageId;
  label: string;
  shortDesc: string;
  completed: boolean;
  hasWarnings: boolean;
  nextActionHint: string;
}

export interface EngineeringProject {
  id: string;
  ownerId: string | null;
  name: string;
  discipline: Discipline;
  templateId: string;
  workflowStage: WorkflowStageId;
  materialId: string;
  params: Record<string, number>;
  specs: ProjectSpecs;
  activeRevision: number;
  createdAt: string;
  updatedAt: string;
}

export interface FullEvaluationBundle {
  project: EngineeringProject;
  template: TemplatePreset;
  material: MaterialSpec;
  cad: CadAssemblyModel;
  calculations: CalculationResult[];
  overallCalcStatus: CheckStatus;
  interference: InterferenceReport;
  simulation: SimulationResult;
  dfm: DfmReport;
  standards: StandardComplianceItem[];
  bim: BimCoordinationReport;
  workflow: WorkflowStageState[];
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'engineer' | 'reviewer';
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface DisciplinePluginDescriptor {
  discipline: Discipline;
  title: string;
  description: string;
  calculators: string[];
  dfmProcesses: string[];
  standards: string[];
  exportFormats: string[];
}
