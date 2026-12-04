import crypto from 'node:crypto';
import type { AuthUser } from '../../shared/types.ts';
import { execRun, logAudit, newId, nowIso, queryOne } from '../db/database.ts';
import { getDefaultParamsForTemplate, getTemplateById } from './templateRegistryService.ts';
import { evaluateProjectBundle } from './workflowService.ts';

interface UserRow {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'engineer' | 'reviewer';
  password_hash: string;
  salt: string;
  created_at: string;
}

export function hashPassword(password: string, salt?: string): { hash: string; salt: string } {
  const actualSalt = salt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, actualSalt, 64).toString('hex');
  return { hash: derived, salt: actualSalt };
}

export function verifyPassword(password: string, storedHash: string, salt: string): boolean {
  const candidate = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(storedHash, 'hex');
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function isAdminConfigured(): boolean {
  const envPass = String(process.env.ADMIN_INITIAL_PASSWORD || '').trim();
  if (envPass) return true;
  const existingAdmin = queryOne<{ id: string }>(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`);
  return Boolean(existingAdmin);
}

export function ensureConfiguredAdminFromEnv(): void {
  const envPass = String(process.env.ADMIN_INITIAL_PASSWORD || '').trim();
  if (!envPass) return;
  const email = String(process.env.ADMIN_EMAIL || 'lead.engineer@kinetix.studio').trim().toLowerCase();
  const existing = queryOne<UserRow>(`SELECT * FROM users WHERE email = ?`, email);
  const { hash, salt } = hashPassword(envPass);
  if (existing) {
    execRun(`UPDATE users SET role = 'admin', password_hash = ?, salt = ? WHERE id = ?`, hash, salt, existing.id);
  } else {
    execRun(
      `INSERT INTO users (id, email, name, role, password_hash, salt, created_at) VALUES (?, ?, ?, 'admin', ?, ?, ?)`,
      newId('usr'),
      email,
      'Lead Engineering Admin',
      hash,
      salt,
      nowIso()
    );
  }
}

export function claimFirstRunAdmin(email: string, name: string, password: string): { ok: boolean; user?: AuthUser; token?: string; error?: string } {
  if (isAdminConfigured()) {
    return { ok: false, error: 'Admin account has already been claimed or configured via environment.' };
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.includes('@') || password.length < 8) {
    return { ok: false, error: 'Valid email and password (minimum 8 characters) are required.' };
  }
  const id = newId('usr');
  const { hash, salt } = hashPassword(password);
  const created = nowIso();
  execRun(
    `INSERT INTO users (id, email, name, role, password_hash, salt, created_at) VALUES (?, ?, ?, 'admin', ?, ?, ?)`,
    id,
    cleanEmail,
    name.trim() || 'Lead Engineer',
    hash,
    salt,
    created
  );
  const token = issueSession(id);
  logAudit(cleanEmail, 'ADMIN_CLAIMED', 'user', id, 'First-run admin account claimed');
  return {
    ok: true,
    token,
    user: { id, email: cleanEmail, name: name.trim() || 'Lead Engineer', role: 'admin', createdAt: created },
  };
}

export function registerUser(email: string, name: string, password: string): { ok: boolean; user?: AuthUser; token?: string; error?: string } {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail.includes('@') || password.length < 8) {
    return { ok: false, error: 'Valid email and password (minimum 8 characters) are required.' };
  }
  const existing = queryOne<{ id: string }>(`SELECT id FROM users WHERE email = ?`, cleanEmail);
  if (existing) {
    return { ok: false, error: 'An account with this email already exists.' };
  }
  const id = newId('usr');
  const { hash, salt } = hashPassword(password);
  const created = nowIso();
  execRun(
    `INSERT INTO users (id, email, name, role, password_hash, salt, created_at) VALUES (?, ?, ?, 'engineer', ?, ?, ?)`,
    id,
    cleanEmail,
    name.trim() || 'Design Engineer',
    hash,
    salt,
    created
  );
  const token = issueSession(id);
  logAudit(cleanEmail, 'USER_REGISTERED', 'user', id, 'Engineer account registered');
  return {
    ok: true,
    token,
    user: { id, email: cleanEmail, name: name.trim() || 'Design Engineer', role: 'engineer', createdAt: created },
  };
}

export function loginUser(email: string, password: string): { ok: boolean; user?: AuthUser; token?: string; error?: string } {
  const cleanEmail = email.trim().toLowerCase();
  const row = queryOne<UserRow>(`SELECT * FROM users WHERE email = ?`, cleanEmail);
  if (!row || !verifyPassword(password, row.password_hash, row.salt)) {
    return { ok: false, error: 'Invalid email or password.' };
  }
  const token = issueSession(row.id);
  logAudit(row.email, 'USER_LOGIN', 'user', row.id, 'Authenticated session issued');
  return {
    ok: true,
    token,
    user: { id: row.id, email: row.email, name: row.name, role: row.role, createdAt: row.created_at },
  };
}

export function issueSession(userId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();
  execRun(
    `INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
    tokenHash,
    userId,
    expiresAt,
    nowIso()
  );
  return rawToken;
}

export function authenticateBearer(authHeader: string | undefined): AuthUser | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const rawToken = match[1].trim();
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const row = queryOne<UserRow & { expires_at: string }>(
    `SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`,
    tokenHash
  );
  if (!row) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    execRun(`DELETE FROM sessions WHERE token_hash = ?`, tokenHash);
    return null;
  }
  return { id: row.id, email: row.email, name: row.name, role: row.role, createdAt: row.created_at };
}

export function seedInitialProjectsIfEmpty(): void {
  ensureConfiguredAdminFromEnv();
  const countRow = queryOne<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM projects`);
  if ((countRow?.cnt || 0) > 0) return;

  const starterTemplateIds = ['mech_gusset_bracket', 'struct_wide_flange_beam', 'prod_gimbal_mount'];
  for (const tplId of starterTemplateIds) {
    const tpl = getTemplateById(tplId);
    const params = getDefaultParamsForTemplate(tpl);
    const id = newId('prj');
    const ts = nowIso();
    const project = {
      id,
      ownerId: null,
      name: tpl.name,
      discipline: tpl.discipline,
      templateId: tpl.id,
      workflowStage: 'sketch' as const,
      materialId: tpl.defaultMaterialId,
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
    const peakStress = stressVals.length ? Math.max(...stressVals) : 0;

    execRun(
      `INSERT INTO revisions (id, project_id, version, summary, author_name, material_id, params_json, metrics_json, diff_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      newId('rev'),
      project.id,
      1,
      'Initial baseline from starter template',
      'Kinetix Template Seeder',
      project.materialId,
      JSON.stringify(project.params),
      JSON.stringify({
        massKg: bundle.cad.massProperties.massKg,
        minSafetyFactor: Math.round(minSf * 100) / 100,
        peakStressMPa: Math.round(peakStress * 100) / 100,
        overallStatus: bundle.overallCalcStatus,
      }),
      null,
      ts
    );
  }
}
