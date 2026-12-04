import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';

let dbInstance: DatabaseSync | null = null;
let currentDbPath: string | null = null;

export function getDatabaseConfigSummary() {
  const driver = (process.env.DATABASE_DRIVER || 'sqlite').toLowerCase();
  const sqlitePath = process.env.SQLITE_DB_PATH || './data/kinetix_studio.db';
  const postgresConfigured = Boolean(String(process.env.DATABASE_URL || '').trim());
  return {
    activeDriver: 'sqlite' as const,
    configuredDriver: driver === 'postgres' ? 'postgres' : 'sqlite',
    sqlitePath,
    postgresConfigured,
    walMode: true,
  };
}

export function getDb(customPath?: string): DatabaseSync {
  const targetPath = customPath || process.env.SQLITE_DB_PATH || './data/kinetix_studio.db';
  if (dbInstance && currentDbPath === targetPath) {
    return dbInstance;
  }

  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore close errors during re-init
    }
    dbInstance = null;
  }

  if (targetPath !== ':memory:') {
    const resolved = path.resolve(targetPath);
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
    dbInstance = new DatabaseSync(resolved);
  } else {
    dbInstance = new DatabaseSync(':memory:');
  }

  currentDbPath = targetPath;
  dbInstance.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    PRAGMA foreign_keys = ON;
  `);
  initSchema(dbInstance);
  return dbInstance;
}

export function closeDb(): void {
  if (dbInstance) {
    try {
      dbInstance.close();
    } catch {
      // ignore
    }
    dbInstance = null;
    currentDbPath = null;
  }
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS system_flags (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'engineer', 'reviewer')),
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      owner_id TEXT,
      name TEXT NOT NULL,
      discipline TEXT NOT NULL CHECK(discipline IN ('mechanical', 'structural', 'product')),
      template_id TEXT NOT NULL,
      workflow_stage TEXT NOT NULL,
      material_id TEXT NOT NULL,
      params_json TEXT NOT NULL,
      specs_json TEXT NOT NULL,
      active_revision INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS revisions (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      version INTEGER NOT NULL,
      summary TEXT NOT NULL,
      author_name TEXT NOT NULL,
      material_id TEXT NOT NULL,
      params_json TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      diff_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calculation_runs (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      provenance TEXT NOT NULL,
      inputs_json TEXT NOT NULL,
      results_json TEXT NOT NULL,
      overall_status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alternatives (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      name TEXT NOT NULL,
      notes TEXT NOT NULL,
      material_id TEXT NOT NULL,
      material_name TEXT NOT NULL,
      params_json TEXT NOT NULL,
      metrics_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS research_entries (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('document', 'web')),
      title TEXT NOT NULL,
      source_url TEXT,
      content TEXT NOT NULL,
      extracted_json TEXT NOT NULL,
      citations_json TEXT NOT NULL,
      provenance TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_email TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_projects_updated ON projects(updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_revisions_project ON revisions(project_id, version DESC);
    CREATE INDEX IF NOT EXISTS idx_calc_runs_project ON calculation_runs(project_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_alternatives_project ON alternatives(project_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_research_project ON research_entries(project_id, created_at DESC);
  `);
}

export function queryAll<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T[] {
  const stmt = getDb().prepare(sql);
  return stmt.all(...params) as unknown as T[];
}

export function queryOne<T = Record<string, unknown>>(sql: string, ...params: SQLInputValue[]): T | undefined {
  const stmt = getDb().prepare(sql);
  return stmt.get(...params) as unknown as T | undefined;
}

export function execRun(sql: string, ...params: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint } {
  const stmt = getDb().prepare(sql);
  return stmt.run(...params);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function logAudit(actorEmail: string, action: string, targetType: string, targetId: string, details: string): void {
  execRun(
    `INSERT INTO audit_logs (id, actor_email, action, target_type, target_id, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    newId('aud'),
    actorEmail,
    action,
    targetType,
    targetId,
    details,
    nowIso()
  );
}
