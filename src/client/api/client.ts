import type {
  AiAssistantReply,
  AuditLogEntry,
  AuthUser,
  DesignAlternative,
  DisciplinePluginDescriptor,
  EngineeringProject,
  FullEvaluationBundle,
  MaterialSpec,
  OptimizationResult,
  ProjectRevision,
  ProjectSpecs,
  ResearchEntry,
  TemplatePreset,
  WorkflowStageId,
} from '../../shared/types.ts';
import { useStudioStore } from '../store/studioStore.ts';

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const token = useStudioStore.getState().authToken;
  const headers: Record<string, string> = {
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, { ...init, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const studioApi = {
  getCatalog: () =>
    apiFetch<{
      materials: MaterialSpec[];
      templates: TemplatePreset[];
      plugins: DisciplinePluginDescriptor[];
    }>('/api/catalog'),

  listProjects: () => apiFetch<{ projects: EngineeringProject[] }>('/api/projects'),

  getProjectBundle: (id: string) =>
    apiFetch<{ bundle: FullEvaluationBundle }>(`/api/projects/${encodeURIComponent(id)}`),

  createProject: (payload: { name: string; templateId: string; materialId?: string }) =>
    apiFetch<{ bundle: FullEvaluationBundle }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateProject: (
    id: string,
    payload: Partial<{
      name: string;
      workflowStage: WorkflowStageId;
      materialId: string;
      params: Record<string, number>;
      specs: ProjectSpecs;
    }>
  ) =>
    apiFetch<{ bundle: FullEvaluationBundle }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  deleteProject: (id: string) =>
    apiFetch<{ ok: boolean }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  evaluateProject: (id: string) =>
    apiFetch<{ bundle: FullEvaluationBundle }>(`/api/projects/${encodeURIComponent(id)}/evaluate`, {
      method: 'POST',
    }),

  optimizeProject: (id: string) =>
    apiFetch<{ optimization: OptimizationResult }>(`/api/projects/${encodeURIComponent(id)}/optimize`, {
      method: 'POST',
    }),

  listRevisions: (id: string) =>
    apiFetch<{ revisions: ProjectRevision[] }>(`/api/projects/${encodeURIComponent(id)}/revisions`),

  commitRevision: (id: string, summary: string) =>
    apiFetch<{ revisions: ProjectRevision[]; activeRevision: number }>(
      `/api/projects/${encodeURIComponent(id)}/revisions`,
      { method: 'POST', body: JSON.stringify({ summary }) }
    ),

  restoreRevision: (projectId: string, revId: string) =>
    apiFetch<{ bundle: FullEvaluationBundle }>(
      `/api/projects/${encodeURIComponent(projectId)}/revisions/${encodeURIComponent(revId)}/restore`,
      { method: 'POST' }
    ),

  listAlternatives: (id: string) =>
    apiFetch<{ alternatives: DesignAlternative[] }>(`/api/projects/${encodeURIComponent(id)}/alternatives`),

  saveAlternative: (
    id: string,
    payload: { name: string; notes: string; materialId?: string; params?: Record<string, number> }
  ) =>
    apiFetch<{ alternatives: DesignAlternative[] }>(
      `/api/projects/${encodeURIComponent(id)}/alternatives`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  promoteAlternative: (projectId: string, altId: string) =>
    apiFetch<{ bundle: FullEvaluationBundle }>(
      `/api/projects/${encodeURIComponent(projectId)}/alternatives/${encodeURIComponent(altId)}/promote`,
      { method: 'POST' }
    ),

  deleteAlternative: (projectId: string, altId: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/projects/${encodeURIComponent(projectId)}/alternatives/${encodeURIComponent(altId)}`,
      { method: 'DELETE' }
    ),

  listResearch: (id: string) =>
    apiFetch<{ entries: ResearchEntry[] }>(`/api/projects/${encodeURIComponent(id)}/research`),

  uploadDocumentResearch: (id: string, title: string, content: string) =>
    apiFetch<{ summary: string; entries: ResearchEntry[] }>(
      `/api/projects/${encodeURIComponent(id)}/research/document`,
      { method: 'POST', body: JSON.stringify({ title, content }) }
    ),

  runWebResearch: (id: string, query: string) =>
    apiFetch<{ entries: ResearchEntry[] }>(`/api/projects/${encodeURIComponent(id)}/research/web`, {
      method: 'POST',
      body: JSON.stringify({ query }),
    }),

  askAssistant: (id: string, question: string) =>
    apiFetch<{ reply: AiAssistantReply }>(`/api/projects/${encodeURIComponent(id)}/assistant`, {
      method: 'POST',
      body: JSON.stringify({ question }),
    }),

  getAuthStatus: () =>
    apiFetch<{
      adminConfigured: boolean;
      user: AuthUser | null;
      database: { activeDriver: string; configuredDriver: string; sqlitePath: string; postgresConfigured: boolean };
    }>('/api/auth/status'),

  claimAdmin: (email: string, name: string, password: string) =>
    apiFetch<{ user: AuthUser; token: string }>('/api/auth/claim-admin', {
      method: 'POST',
      body: JSON.stringify({ email, name, password }),
    }),

  register: (email: string, name: string, password: string) =>
    apiFetch<{ user: AuthUser; token: string }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, name, password }),
    }),

  login: (email: string, password: string) =>
    apiFetch<{ user: AuthUser; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  logout: () => apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  getAdminOverview: () =>
    apiFetch<{
      users: AuthUser[];
      auditLogs: AuditLogEntry[];
      totalCalculationRuns: number;
      database: { activeDriver: string; configuredDriver: string; sqlitePath: string; postgresConfigured: boolean };
      plugins: DisciplinePluginDescriptor[];
    }>('/api/admin/overview'),
};
