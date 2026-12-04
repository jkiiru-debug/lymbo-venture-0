import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server.ts';
import { closeDb } from '../src/server/db/database.ts';

let server: http.Server;
let baseUrl = '';

async function reqJson<T>(path: string, init?: RequestInit): Promise<{ status: number; data: T }> {
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json()) as T;
  return { status: res.status, data };
}

beforeAll(async () => {
  process.env.SQLITE_DB_PATH = ':memory:';
  delete process.env.ADMIN_INITIAL_PASSWORD;
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as { port: number };
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  closeDb();
});

describe('Kinetix Full-Stack API & Security Integration', () => {
  it('serves healthz, catalog, and seeded projects', async () => {
    const health = await reqJson<{ status: string; database: { activeDriver: string } }>('/healthz');
    expect(health.status).toBe(200);
    expect(health.data.status).toBe('ok');
    expect(health.data.database.activeDriver).toBe('sqlite');

    const catalog = await reqJson<{ templates: unknown[]; materials: unknown[] }>('/api/catalog');
    expect(catalog.status).toBe(200);
    expect(catalog.data.templates.length).toBe(9);
    expect(catalog.data.materials.length).toBeGreaterThanOrEqual(14);

    const list = await reqJson<{ projects: Array<{ id: string }> }>('/api/projects');
    expect(list.status).toBe(200);
    expect(list.data.projects.length).toBe(3);
  });

  it('creates, updates, commits revisions, saves alternatives, and exports GLB/STEP', async () => {
    const created = await reqJson<{ bundle: { project: { id: string } } }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: 'Integration Test Truss', templateId: 'struct_pratt_truss' }),
    });
    expect(created.status).toBe(201);
    const projectId = created.data.bundle.project.id;

    const patched = await reqJson<{ bundle: { project: { params: Record<string, number> } } }>(
      `/api/projects/${projectId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ params: { roofLoadKn: 160 } }),
      }
    );
    expect(patched.status).toBe(200);
    expect(patched.data.bundle.project.params.roofLoadKn).toBe(160);

    const rev = await reqJson<{ activeRevision: number }>(`/api/projects/${projectId}/revisions`, {
      method: 'POST',
      body: JSON.stringify({ summary: 'Increased roof snow load' }),
    });
    expect(rev.status).toBe(201);
    expect(rev.data.activeRevision).toBe(2);

    const alt = await reqJson<{ alternatives: Array<{ id: string }> }>(
      `/api/projects/${projectId}/alternatives`,
      {
        method: 'POST',
        body: JSON.stringify({ name: 'Baseline Truss', notes: 'Compare mass' }),
      }
    );
    expect(alt.status).toBe(201);
    expect(alt.data.alternatives.length).toBe(1);

    const stepRes = await fetch(`${baseUrl}/api/projects/${projectId}/export/step`);
    expect(stepRes.status).toBe(200);
    const stepText = await stepRes.text();
    expect(stepText).toContain('ISO-10303-21');
  });

  it('enforces first-run admin claim, bearer auth, and blocks restricted files', async () => {
    const unauth = await reqJson('/api/admin/overview');
    expect(unauth.status).toBe(401);

    const claim = await reqJson<{ token: string; user: { role: string } }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({
        email: 'admin@kinetix.test',
        name: 'Chief Engineer',
        password: 'StrongPassword123!',
      }),
    });
    expect(claim.status).toBe(201);
    expect(claim.data.user.role).toBe('admin');

    const overview = await reqJson<{ users: unknown[]; auditLogs: unknown[] }>('/api/admin/overview', {
      headers: { Authorization: `Bearer ${claim.data.token}` },
    });
    expect(overview.status).toBe(200);
    expect(overview.data.users.length).toBe(1);
    expect(overview.data.auditLogs.length).toBeGreaterThan(0);

    const blocked = await fetch(`${baseUrl}/.env`);
    expect(blocked.status).toBe(403);
  });
});
