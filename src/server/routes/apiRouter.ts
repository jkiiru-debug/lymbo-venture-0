import { Router, type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import type {
  AuthUser,
  DesignAlternative,
  EngineeringProject,
  ProjectRevision,
  ResearchEntry,
} from '../../shared/types.ts';
import {
  execRun,
  getDatabaseConfigSummary,
  logAudit,
  newId,
  nowIso,
  queryAll,
  queryOne,
} from '../db/database.ts';
import { askEngineeringAssistant } from '../services/aiOrchestratorService.ts';
import {
  authenticateBearer,
  claimFirstRunAdmin,
  hashToken,
  isAdminConfigured,
  loginUser,
  registerUser,
} from '../services/authService.ts';
import {
  buildCadAssembly,
  generateGlbBinary,
  generateIfcExport,
  generateIgesExport,
  generateStepExport,
} from '../services/cadKernelService.ts';
import { getMaterialById, MATERIAL_LIBRARY } from '../services/materialLibraryService.ts';
import { parseEngineeringDocument, runCitedWebResearch } from '../services/researchService.ts';
import { runDeterministicOptimizer } from '../services/simulationService.ts';
import { computeRevisionDiff } from '../services/standardsAndRevisionService.ts';
import {
  DISCIPLINE_PLUGINS,
  getDefaultParamsForTemplate,
  getTemplateById,
  TEMPLATE_REGISTRY,
} from '../services/templateRegistryService.ts';
import { evaluateProjectBundle } from '../services/workflowService.ts';

interface ProjectRow {
  id: string;
  owner_id: string | null;
  name: string;
  discipline: 'mechanical' | 'structural' | 'product';
  template_id: string;
  workflow_stage: EngineeringProject['workflowStage'];
  material_id: string;
  params_json: string;
  specs_json: string;
  active_revision: number;
  created_at: string;
  updated_at: string;
}

interface RevisionRow {
  id: string;
  project_id: string;
  version: number;
  summary: string;
  author_name: string;
  material_id: string;
  params_json: string;
  metrics_json: string;
  diff_json: string | null;
  created_at: string;
}

interface AlternativeRow {
  id: string;
  project_id: string;
  name: string;
  notes: string;
  material_id: string;
  material_name: string;
  params_json: string;
  metrics_json: string;
  created_at: string;
}

interface ResearchRow {
  id: string;
  project_id: string;
  kind: 'document' | 'web';
  title: string;
  source_url: string | null;
  content: string;
  extracted_json: string;
  citations_json: string;
  provenance: ResearchEntry['provenance'];
  created_at: string;
}

function rowToProject(row: ProjectRow): EngineeringProject {
  return {
    id: row.id,
    ownerId: row.owner_id,
    name: row.name,
    discipline: row.discipline,
    templateId: row.template_id,
    workflowStage: row.workflow_stage,
    materialId: row.material_id,
    params: JSON.parse(row.params_json),
    specs: JSON.parse(row.specs_json),
    activeRevision: row.active_revision,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function rowToRevision(row: RevisionRow): ProjectRevision {
  return {
    id: row.id,
    projectId: row.project_id,
    version: row.version,
    summary: row.summary,
    authorName: row.author_name,
    materialId: row.material_id,
    params: JSON.parse(row.params_json),
    metricsSummary: JSON.parse(row.metrics_json),
    diff: row.diff_json ? JSON.parse(row.diff_json) : null,
    createdAt: row.created_at,
  };
}

function rowToAlternative(row: AlternativeRow): DesignAlternative {
  return {
    id: row.id,
    projectId: row.project_id,
    name: row.name,
    notes: row.notes,
    materialId: row.material_id,
    materialName: row.material_name,
    params: JSON.parse(row.params_json),
    metrics: JSON.parse(row.metrics_json),
    createdAt: row.created_at,
  };
}

function rowToResearch(row: ResearchRow): ResearchEntry {
  return {
    id: row.id,
    projectId: row.project_id,
    kind: row.kind,
    title: row.title,
    sourceUrl: row.source_url,
    content: row.content,
    extractedSpecs: JSON.parse(row.extracted_json),
    citations: JSON.parse(row.citations_json),
    provenance: row.provenance,
    createdAt: row.created_at,
  };
}

function getActor(req: Request): AuthUser | null {
  return authenticateBearer(req.headers.authorization);
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const user = getActor(req);
  if (!user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (user.role !== 'admin') {
    res.status(403).json({ error: 'Admin role required.' });
    return;
  }
  next();
}

const createProjectSchema = z.object({
  name: z.string().min(2).max(120),
  templateId: z.string().min(2).max(80),
  materialId: z.string().optional(),
});

const updateProjectSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  workflowStage: z.enum(['setup', 'sketch', 'calculations', 'simulation', 'manufacturing', 'export']).optional(),
  materialId: z.string().min(2).max(80).optional(),
  params: z.record(z.string(), z.number().finite()).optional(),
  specs: z
    .object({
      targetSafetyFactor: z.number().min(1).max(10),
      maxDeflectionMm: z.number().min(0.01).max(500),
      operatingTempC: z.number().min(-60).max(800),
      manufacturingProcess: z.enum(['cnc_milling', 'sheet_metal', 'injection_molding', 'fdm_3d_print', 'structural_steel']),
      environment: z.enum(['indoor_dry', 'outdoor_corrosive', 'elevated_temp', 'cleanroom']),
      designNotes: z.string().max(1000),
    })
    .optional(),
});

export function createApiRouter(): Router {
  const router = Router();

  router.get('/healthz', (_req, res) => {
    try {
      const projCount = queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM projects');
      res.json({
        status: 'ok',
        service: 'kinetix-engineering-studio',
        database: getDatabaseConfigSummary(),
        projectCount: projCount?.cnt ?? 0,
        aiConfigured: Boolean(String(process.env.GEMINI_API_KEY || '').trim()),
      });
    } catch (err) {
      res.status(500).json({ status: 'error', error: err instanceof Error ? err.message : 'DB failure' });
    }
  });

  router.get('/api/catalog', (_req, res) => {
    res.json({
      materials: MATERIAL_LIBRARY,
      templates: TEMPLATE_REGISTRY,
      plugins: DISCIPLINE_PLUGINS,
    });
  });

  // --- Projects ---
  router.get('/api/projects', (_req, res) => {
    const rows = queryAll<ProjectRow>('SELECT * FROM projects ORDER BY updated_at DESC');
    res.json({ projects: rows.map(rowToProject) });
  });

  router.post('/api/projects', (req, res) => {
    const parsed = createProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid project payload', details: parsed.error.flatten() });
      return;
    }
    const tpl = getTemplateById(parsed.data.templateId);
    const matId = parsed.data.materialId || tpl.defaultMaterialId;
    const params = getDefaultParamsForTemplate(tpl);
    const id = newId('prj');
    const ts = nowIso();
    const actor = getActor(req);

    const project: EngineeringProject = {
      id,
      ownerId: actor?.id ?? null,
      name: parsed.data.name.trim(),
      discipline: tpl.discipline,
      templateId: tpl.id,
      workflowStage: 'setup',
      materialId: matId,
      params,
      specs: tpl.defaultSpecs,
      activeRevision: 1,
      createdAt: ts,
      updatedAt: ts,
    };

    execRun(
      `INSERT INTO projects (id, owner_id, name, discipline, template_id, workflow_stage, material_id, params_json, specs_json, active_revision, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      project.id,
      project.ownerId,
      project.name,
      project.discipline,
      project.templateId,
      project.workflowStage,
      project.materialId,
      JSON.stringify(project.params),
      JSON.stringify(project.specs),
      project.activeRevision,
      project.createdAt,
      project.updatedAt
    );

    const bundle = evaluateProjectBundle(project);
    const sfs = bundle.calculations.map((c) => c.safetyFactor).filter((v): v is number => v !== null);
    const minSf = sfs.length ? Math.min(...sfs) : 2.0;
    const stressVals = bundle.calculations.filter((c) => c.unit === 'MPa').map((c) => c.value);

    execRun(
      `INSERT INTO revisions (id, project_id, version, summary, author_name, material_id, params_json, metrics_json, diff_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('rev'),
      project.id,
      1,
      `Created from ${tpl.name}`,
      actor?.name || 'Studio Engineer',
      project.materialId,
      JSON.stringify(project.params),
      JSON.stringify({
        massKg: bundle.cad.massProperties.massKg,
        minSafetyFactor: Math.round(minSf * 100) / 100,
        peakStressMPa: stressVals.length ? Math.max(...stressVals) : 0,
        overallStatus: bundle.overallCalcStatus,
      }),
      null,
      ts
    );

    logAudit(actor?.email || 'workspace-guest', 'PROJECT_CREATED', 'project', project.id, project.name);
    res.status(201).json({ bundle });
  });

  router.get('/api/projects/:id', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const project = rowToProject(row);
    const bundle = evaluateProjectBundle(project);
    res.json({ bundle });
  });

  router.patch('/api/projects/:id', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const parsed = updateProjectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid update payload', details: parsed.error.flatten() });
      return;
    }

    const existing = rowToProject(row);
    const updated: EngineeringProject = {
      ...existing,
      name: parsed.data.name ? parsed.data.name.trim() : existing.name,
      workflowStage: parsed.data.workflowStage || existing.workflowStage,
      materialId: parsed.data.materialId || existing.materialId,
      params: parsed.data.params ? { ...existing.params, ...parsed.data.params } : existing.params,
      specs: parsed.data.specs || existing.specs,
      updatedAt: nowIso(),
    };

    execRun(
      `UPDATE projects SET name = ?, workflow_stage = ?, material_id = ?, params_json = ?, specs_json = ?, updated_at = ? WHERE id = ?`,
      updated.name,
      updated.workflowStage,
      updated.materialId,
      JSON.stringify(updated.params),
      JSON.stringify(updated.specs),
      updated.updatedAt,
      updated.id
    );

    const bundle = evaluateProjectBundle(updated);
    res.json({ bundle });
  });

  router.delete('/api/projects/:id', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    execRun('DELETE FROM projects WHERE id = ?', req.params.id);
    const actor = getActor(req);
    logAudit(actor?.email || 'workspace-guest', 'PROJECT_DELETED', 'project', req.params.id, row.name);
    res.json({ ok: true });
  });

  // --- Deterministic Evaluation & Optimization ---
  router.post('/api/projects/:id/evaluate', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const project = rowToProject(row);
    const bundle = evaluateProjectBundle(project);

    execRun(
      `INSERT INTO calculation_runs (id, project_id, kind, provenance, inputs_json, results_json, overall_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('run'),
      project.id,
      'full_deterministic_eval',
      'deterministic_calc',
      JSON.stringify({ materialId: project.materialId, params: project.params, specs: project.specs }),
      JSON.stringify({ calculations: bundle.calculations, interference: bundle.interference }),
      bundle.overallCalcStatus,
      nowIso()
    );

    res.json({ bundle });
  });

  router.post('/api/projects/:id/optimize', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const project = rowToProject(row);
    const template = getTemplateById(project.templateId);
    const material = getMaterialById(project.materialId);
    const optimization = runDeterministicOptimizer(template, project.params, material, project.specs);
    res.json({ optimization });
  });

  // --- CAD & BIM File Exports ---
  router.get('/api/projects/:id/export/:format', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const project = rowToProject(row);
    const material = getMaterialById(project.materialId);
    const cad = buildCadAssembly(project.templateId, project.params, material);
    const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'kinetix-part';
    const format = String(req.params.format || '').toLowerCase();

    if (format === 'step' || format === 'stp') {
      const content = generateStepExport(project.name, cad, material);
      res.setHeader('Content-Type', 'application/step');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.step"`);
      res.send(content);
      return;
    }
    if (format === 'iges' || format === 'igs') {
      const content = generateIgesExport(project.name, cad);
      res.setHeader('Content-Type', 'application/iges');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.iges"`);
      res.send(content);
      return;
    }
    if (format === 'ifc') {
      const content = generateIfcExport(project.name, cad, material);
      res.setHeader('Content-Type', 'application/x-step');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.ifc"`);
      res.send(content);
      return;
    }
    if (format === 'glb') {
      const buf = generateGlbBinary(cad);
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}.glb"`);
      res.send(buf);
      return;
    }
    if (format === 'json') {
      const bundle = evaluateProjectBundle(project);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('Content-Disposition', `attachment; filename="${slug}-engineering-bundle.json"`);
      res.send(JSON.stringify(bundle, null, 2));
      return;
    }

    res.status(400).json({ error: 'Unsupported export format. Use step, iges, glb, ifc, or json.' });
  });

  // --- Revisions ---
  router.get('/api/projects/:id/revisions', (req, res) => {
    const rows = queryAll<RevisionRow>('SELECT * FROM revisions WHERE project_id = ? ORDER BY version DESC', req.params.id);
    res.json({ revisions: rows.map(rowToRevision) });
  });

  router.post('/api/projects/:id/revisions', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const project = rowToProject(row);
    const bundle = evaluateProjectBundle(project);
    const prevRows = queryAll<RevisionRow>('SELECT * FROM revisions WHERE project_id = ? ORDER BY version DESC LIMIT 1', project.id);
    const prevRev = prevRows[0] ? rowToRevision(prevRows[0]) : undefined;

    const sfs = bundle.calculations.map((c) => c.safetyFactor).filter((v): v is number => v !== null);
    const minSf = sfs.length ? Math.min(...sfs) : 2.0;
    const stressVals = bundle.calculations.filter((c) => c.unit === 'MPa').map((c) => c.value);
    const metricsSummary = {
      massKg: bundle.cad.massProperties.massKg,
      minSafetyFactor: Math.round(minSf * 100) / 100,
      peakStressMPa: stressVals.length ? Math.max(...stressVals) : 0,
      overallStatus: bundle.overallCalcStatus,
    };

    const nextVersion = (prevRev?.version || project.activeRevision || 0) + 1;
    const summary = String((req.body as { summary?: string })?.summary || `Revision v${nextVersion}`).trim().slice(0, 200);
    const actor = getActor(req);
    const diff = computeRevisionDiff(prevRev, project.materialId, project.params, metricsSummary);
    const revId = newId('rev');
    const ts = nowIso();

    execRun(
      `INSERT INTO revisions (id, project_id, version, summary, author_name, material_id, params_json, metrics_json, diff_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      revId,
      project.id,
      nextVersion,
      summary,
      actor?.name || 'Studio Engineer',
      project.materialId,
      JSON.stringify(project.params),
      JSON.stringify(metricsSummary),
      diff ? JSON.stringify(diff) : null,
      ts
    );

    execRun('UPDATE projects SET active_revision = ?, updated_at = ? WHERE id = ?', nextVersion, ts, project.id);
    logAudit(actor?.email || 'workspace-guest', 'REVISION_COMMITTED', 'revision', revId, `${project.name} v${nextVersion}`);

    const updatedRows = queryAll<RevisionRow>('SELECT * FROM revisions WHERE project_id = ? ORDER BY version DESC', project.id);
    res.status(201).json({ revisions: updatedRows.map(rowToRevision), activeRevision: nextVersion });
  });

  router.post('/api/projects/:id/revisions/:revId/restore', (req, res) => {
    const revRow = queryOne<RevisionRow>(
      'SELECT * FROM revisions WHERE id = ? AND project_id = ?',
      req.params.revId,
      req.params.id
    );
    if (!revRow) {
      res.status(404).json({ error: 'Revision not found' });
      return;
    }
    const ts = nowIso();
    execRun(
      'UPDATE projects SET material_id = ?, params_json = ?, active_revision = ?, updated_at = ? WHERE id = ?',
      revRow.material_id,
      revRow.params_json,
      revRow.version,
      ts,
      req.params.id
    );
    const projRow = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id)!;
    const bundle = evaluateProjectBundle(rowToProject(projRow));
    res.json({ bundle });
  });

  // --- Design Alternatives ---
  router.get('/api/projects/:id/alternatives', (req, res) => {
    const rows = queryAll<AlternativeRow>('SELECT * FROM alternatives WHERE project_id = ? ORDER BY created_at DESC', req.params.id);
    res.json({ alternatives: rows.map(rowToAlternative) });
  });

  router.post('/api/projects/:id/alternatives', (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const body = req.body as { name?: string; notes?: string; materialId?: string; params?: Record<string, number> };
    const project = rowToProject(row);
    const altProject: EngineeringProject = {
      ...project,
      materialId: body.materialId || project.materialId,
      params: body.params ? { ...project.params, ...body.params } : project.params,
    };
    const bundle = evaluateProjectBundle(altProject);
    const sfs = bundle.calculations.map((c) => c.safetyFactor).filter((v): v is number => v !== null);
    const minSf = sfs.length ? Math.min(...sfs) : 2.0;
    const stressVals = bundle.calculations.filter((c) => c.unit === 'MPa').map((c) => c.value);
    const deflVals = bundle.calculations
      .filter((c) => c.unit === 'mm' && c.category !== 'Thermal' && c.category !== 'Tolerances')
      .map((c) => c.value);

    const id = newId('alt');
    const ts = nowIso();
    const metrics = {
      massKg: bundle.cad.massProperties.massKg,
      estimatedCostUsd: bundle.cad.massProperties.estimatedMaterialCostUsd,
      peakStressMPa: stressVals.length ? Math.max(...stressVals) : 0,
      maxDeflectionMm: deflVals.length ? Math.max(...deflVals) : 0,
      minSafetyFactor: Math.round(minSf * 100) / 100,
      dfmReadiness: bundle.dfm.readinessScore,
      overallStatus: bundle.overallCalcStatus,
    };

    execRun(
      `INSERT INTO alternatives (id, project_id, name, notes, material_id, material_name, params_json, metrics_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      project.id,
      String(body.name || `Variant (${bundle.material.name})`).trim().slice(0, 100),
      String(body.notes || 'Captured design alternative').trim().slice(0, 300),
      bundle.material.id,
      bundle.material.name,
      JSON.stringify(altProject.params),
      JSON.stringify(metrics),
      ts
    );

    const rows = queryAll<AlternativeRow>('SELECT * FROM alternatives WHERE project_id = ? ORDER BY created_at DESC', project.id);
    res.status(201).json({ alternatives: rows.map(rowToAlternative) });
  });

  router.post('/api/projects/:id/alternatives/:altId/promote', (req, res) => {
    const alt = queryOne<AlternativeRow>(
      'SELECT * FROM alternatives WHERE id = ? AND project_id = ?',
      req.params.altId,
      req.params.id
    );
    if (!alt) {
      res.status(404).json({ error: 'Alternative not found' });
      return;
    }
    execRun(
      'UPDATE projects SET material_id = ?, params_json = ?, updated_at = ? WHERE id = ?',
      alt.material_id,
      alt.params_json,
      nowIso(),
      req.params.id
    );
    const projRow = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id)!;
    const bundle = evaluateProjectBundle(rowToProject(projRow));
    res.json({ bundle });
  });

  router.delete('/api/projects/:id/alternatives/:altId', (req, res) => {
    execRun('DELETE FROM alternatives WHERE id = ? AND project_id = ?', req.params.altId, req.params.id);
    res.json({ ok: true });
  });

  // --- Document Parsing & Cited Web Research ---
  router.get('/api/projects/:id/research', (req, res) => {
    const rows = queryAll<ResearchRow>('SELECT * FROM research_entries WHERE project_id = ? ORDER BY created_at DESC', req.params.id);
    res.json({ entries: rows.map(rowToResearch) });
  });

  router.post('/api/projects/:id/research/document', (req, res) => {
    const proj = queryOne<ProjectRow>('SELECT id FROM projects WHERE id = ?', req.params.id);
    if (!proj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const body = req.body as { title?: string; content?: string };
    const title = String(body.title || 'Uploaded Specification').trim().slice(0, 140);
    const content = String(body.content || '').trim().slice(0, 50000);
    if (!content) {
      res.status(400).json({ error: 'Document content is required.' });
      return;
    }
    const parsed = parseEngineeringDocument(title, content);
    const id = newId('res');
    const ts = nowIso();
    execRun(
      `INSERT INTO research_entries (id, project_id, kind, title, source_url, content, extracted_json, citations_json, provenance, created_at)
       VALUES (?, ?, 'document', ?, NULL, ?, ?, '[]', 'uploaded_document', ?)`,
      id,
      req.params.id,
      parsed.title,
      content,
      JSON.stringify(parsed.extractedSpecs),
      ts
    );
    const rows = queryAll<ResearchRow>('SELECT * FROM research_entries WHERE project_id = ? ORDER BY created_at DESC', req.params.id);
    res.status(201).json({ summary: parsed.summary, entries: rows.map(rowToResearch) });
  });

  router.post('/api/projects/:id/research/web', async (req, res) => {
    const proj = queryOne<ProjectRow>('SELECT id, discipline FROM projects WHERE id = ?', req.params.id);
    if (!proj) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const query = String((req.body as { query?: string })?.query || '').trim().slice(0, 500);
    if (!query) {
      res.status(400).json({ error: 'Research query is required.' });
      return;
    }
    const result = await runCitedWebResearch(query, proj.discipline);
    if (!result.ok) {
      res.status(503).json({ error: result.error });
      return;
    }
    const id = newId('res');
    const ts = nowIso();
    execRun(
      `INSERT INTO research_entries (id, project_id, kind, title, source_url, content, extracted_json, citations_json, provenance, created_at)
       VALUES (?, ?, 'web', ?, ?, ?, '[]', ?, 'web_research', ?)`,
      id,
      req.params.id,
      query,
      result.citations[0]?.uri || null,
      result.answer || '',
      JSON.stringify(result.citations),
      ts
    );
    const rows = queryAll<ResearchRow>('SELECT * FROM research_entries WHERE project_id = ? ORDER BY created_at DESC', req.params.id);
    res.status(201).json({ entries: rows.map(rowToResearch) });
  });

  // --- Traceable AI Assistant ---
  router.post('/api/projects/:id/assistant', async (req, res) => {
    const row = queryOne<ProjectRow>('SELECT * FROM projects WHERE id = ?', req.params.id);
    if (!row) {
      res.status(404).json({ error: 'Project not found' });
      return;
    }
    const question = String((req.body as { question?: string })?.question || '').trim().slice(0, 1500);
    if (!question) {
      res.status(400).json({ error: 'Question is required.' });
      return;
    }
    const bundle = evaluateProjectBundle(rowToProject(row));
    const result = await askEngineeringAssistant(question, bundle);
    if (!result.ok || !result.reply) {
      res.status(503).json({ error: result.error || 'AI Assistant unavailable.' });
      return;
    }
    res.json({ reply: result.reply });
  });

  // --- Auth & Admin ---
  router.get('/api/auth/status', (req, res) => {
    const user = getActor(req);
    res.json({
      adminConfigured: isAdminConfigured(),
      user,
      database: getDatabaseConfigSummary(),
    });
  });

  router.post('/api/auth/claim-admin', (req, res) => {
    const { email, name, password } = (req.body || {}) as { email?: string; name?: string; password?: string };
    const result = claimFirstRunAdmin(String(email || ''), String(name || ''), String(password || ''));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ user: result.user, token: result.token });
  });

  router.post('/api/auth/register', (req, res) => {
    const { email, name, password } = (req.body || {}) as { email?: string; name?: string; password?: string };
    const result = registerUser(String(email || ''), String(name || ''), String(password || ''));
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ user: result.user, token: result.token });
  });

  router.post('/api/auth/login', (req, res) => {
    const { email, password } = (req.body || {}) as { email?: string; password?: string };
    const result = loginUser(String(email || ''), String(password || ''));
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    res.json({ user: result.user, token: result.token });
  });

  router.post('/api/auth/logout', (req, res) => {
    const match = req.headers.authorization?.match(/^Bearer\s+(.+)$/i);
    if (match?.[1]) {
      execRun('DELETE FROM sessions WHERE token_hash = ?', hashToken(match[1].trim()));
    }
    res.json({ ok: true });
  });

  router.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const users = queryAll<{ id: string; email: string; name: string; role: string; created_at: string }>(
      'SELECT id, email, name, role, created_at FROM users ORDER BY created_at DESC'
    );
    const logs = queryAll<{
      id: string;
      actor_email: string;
      action: string;
      target_type: string;
      target_id: string;
      details: string;
      created_at: string;
    }>('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 50');

    const runCount = queryOne<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM calculation_runs');
    res.json({
      users,
      auditLogs: logs.map((l) => ({
        id: l.id,
        actorEmail: l.actor_email,
        action: l.action,
        targetType: l.target_type,
        targetId: l.target_id,
        details: l.details,
        createdAt: l.created_at,
      })),
      totalCalculationRuns: runCount?.cnt ?? 0,
      database: getDatabaseConfigSummary(),
      plugins: DISCIPLINE_PLUGINS,
    });
  });

  return router;
}
