import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Moon,
  Plus,
  Sun,
} from 'lucide-react';
import type {
  AiAssistantReply,
  Discipline,
  OptimizationResult,
  ProjectSpecs,
  WorkflowStageId,
} from './shared/types.ts';
import { studioApi } from './client/api/client.ts';
import { CadViewport3D } from './client/components/CadViewport3D.tsx';
import { CalculationsPanel } from './client/components/CalculationsPanel.tsx';
import { ManufacturingAndStandardsPanel } from './client/components/ManufacturingAndStandardsPanel.tsx';
import { StatusStamp } from './client/components/ProvenanceBadge.tsx';
import {
  ExportDeliverablesPanel,
  ResearchAndAssistantPanel,
} from './client/components/ResearchAndAssistantPanel.tsx';
import {
  ParametersAndAssembliesPanel,
  SetupSpecsPanel,
} from './client/components/SetupAndParamsPanel.tsx';
import { SimulationAndAlternativesPanel } from './client/components/SimulationAndAlternativesPanel.tsx';
import { Sketch2DStudio } from './client/components/Sketch2DStudio.tsx';
import {
  AccountAndAdminView,
  StandardsReferenceView,
  TemplatesGalleryView,
} from './client/components/TemplatesAndAccountViews.tsx';
import { useStudioStore, type TopView } from './client/store/studioStore.ts';

export default function App() {
  const queryClient = useQueryClient();

  const activeView = useStudioStore((s) => s.activeView);
  const activeProjectId = useStudioStore((s) => s.activeProjectId);
  const disciplineFilter = useStudioStore((s) => s.disciplineFilter);
  const activeStage = useStudioStore((s) => s.activeStage);
  const showAllPanels = useStudioStore((s) => s.showAllPanels);
  const darkMode = useStudioStore((s) => s.darkMode);

  const setActiveView = useStudioStore((s) => s.setActiveView);
  const setActiveProjectId = useStudioStore((s) => s.setActiveProjectId);
  const setDisciplineFilter = useStudioStore((s) => s.setDisciplineFilter);
  const setActiveStage = useStudioStore((s) => s.setActiveStage);
  const setShowAllPanels = useStudioStore((s) => s.setShowAllPanels);
  const toggleDarkMode = useStudioStore((s) => s.toggleDarkMode);

  const [optimization, setOptimization] = useState<OptimizationResult | null>(null);
  const [assistantHistory, setAssistantHistory] = useState<Array<{ question: string; reply: AiAssistantReply }>>([]);
  const [assistantError, setAssistantError] = useState<string | null>(null);
  const [researchError, setResearchError] = useState<string | null>(null);
  const [bannerNotice, setBannerNotice] = useState<string | null>(null);

  const catalogQuery = useQuery({
    queryKey: ['catalog'],
    queryFn: studioApi.getCatalog,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: studioApi.listProjects,
  });

  const visibleProjects = useMemo(() => {
    const list = projectsQuery.data?.projects || [];
    if (disciplineFilter === 'all') return list;
    const filtered = list.filter((p) => p.discipline === disciplineFilter);
    return filtered.length ? filtered : list;
  }, [projectsQuery.data, disciplineFilter]);

  useEffect(() => {
    if (!activeProjectId && visibleProjects.length > 0) {
      setActiveProjectId(visibleProjects[0].id);
    }
  }, [activeProjectId, visibleProjects, setActiveProjectId]);

  const effectiveProjectId = activeProjectId || visibleProjects[0]?.id || null;

  const bundleQuery = useQuery({
    queryKey: ['projectBundle', effectiveProjectId],
    queryFn: () => studioApi.getProjectBundle(effectiveProjectId!),
    enabled: Boolean(effectiveProjectId),
  });

  const revisionsQuery = useQuery({
    queryKey: ['revisions', effectiveProjectId],
    queryFn: () => studioApi.listRevisions(effectiveProjectId!),
    enabled: Boolean(effectiveProjectId),
  });

  const alternativesQuery = useQuery({
    queryKey: ['alternatives', effectiveProjectId],
    queryFn: () => studioApi.listAlternatives(effectiveProjectId!),
    enabled: Boolean(effectiveProjectId),
  });

  const researchQuery = useQuery({
    queryKey: ['research', effectiveProjectId],
    queryFn: () => studioApi.listResearch(effectiveProjectId!),
    enabled: Boolean(effectiveProjectId),
  });

  // Debounced parameter patch
  const paramTimerRef = useRef<number | null>(null);

  const updateProjectMutation = useMutation({
    mutationFn: (patch: {
      name?: string;
      workflowStage?: WorkflowStageId;
      materialId?: string;
      params?: Record<string, number>;
      specs?: ProjectSpecs;
    }) => studioApi.updateProject(effectiveProjectId!, patch),
    onSuccess: (res) => {
      queryClient.setQueryData(['projectBundle', effectiveProjectId], res);
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const handleDebouncedParams = (nextParams: Record<string, number>) => {
    if (!effectiveProjectId) return;
    if (paramTimerRef.current) window.clearTimeout(paramTimerRef.current);
    paramTimerRef.current = window.setTimeout(() => {
      updateProjectMutation.mutate({ params: nextParams });
    }, 140);
  };

  const createProjectMutation = useMutation({
    mutationFn: studioApi.createProject,
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      setActiveProjectId(res.bundle.project.id);
      setActiveStage('setup');
      setActiveView('workspace');
      setOptimization(null);
      setAssistantHistory([]);
      setBannerNotice(`Created project "${res.bundle.project.name}".`);
    },
  });

  const evaluateMutation = useMutation({
    mutationFn: () => studioApi.evaluateProject(effectiveProjectId!),
    onSuccess: (res) => {
      queryClient.setQueryData(['projectBundle', effectiveProjectId], res);
      setBannerNotice('Verified deterministic calculation run recorded to SQLite.');
    },
  });

  const optimizeMutation = useMutation({
    mutationFn: () => studioApi.optimizeProject(effectiveProjectId!),
    onSuccess: (res) => {
      setOptimization(res.optimization);
    },
  });

  const commitRevisionMutation = useMutation({
    mutationFn: (summary: string) => studioApi.commitRevision(effectiveProjectId!, summary),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['revisions', effectiveProjectId] });
      void queryClient.invalidateQueries({ queryKey: ['projectBundle', effectiveProjectId] });
      setBannerNotice('Revision snapshot committed.');
    },
  });

  const restoreRevisionMutation = useMutation({
    mutationFn: (revId: string) => studioApi.restoreRevision(effectiveProjectId!, revId),
    onSuccess: (res) => {
      queryClient.setQueryData(['projectBundle', effectiveProjectId], res);
      setBannerNotice(`Restored revision v${res.bundle.project.activeRevision}.`);
    },
  });

  const saveAlternativeMutation = useMutation({
    mutationFn: (p: { name: string; notes: string }) =>
      studioApi.saveAlternative(effectiveProjectId!, p),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['alternatives', effectiveProjectId] });
      setBannerNotice('Design alternative captured for comparison.');
    },
  });

  const promoteAlternativeMutation = useMutation({
    mutationFn: (altId: string) => studioApi.promoteAlternative(effectiveProjectId!, altId),
    onSuccess: (res) => {
      queryClient.setQueryData(['projectBundle', effectiveProjectId], res);
      setBannerNotice('Alternative loaded into active workspace.');
    },
  });

  const deleteAlternativeMutation = useMutation({
    mutationFn: (altId: string) => studioApi.deleteAlternative(effectiveProjectId!, altId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['alternatives', effectiveProjectId] });
    },
  });

  const uploadDocMutation = useMutation({
    mutationFn: ({ title, content }: { title: string; content: string }) =>
      studioApi.uploadDocumentResearch(effectiveProjectId!, title, content),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['research', effectiveProjectId] });
      setBannerNotice(res.summary);
    },
  });

  const webResearchMutation = useMutation({
    mutationFn: (query: string) => studioApi.runWebResearch(effectiveProjectId!, query),
    onSuccess: () => {
      setResearchError(null);
      void queryClient.invalidateQueries({ queryKey: ['research', effectiveProjectId] });
    },
    onError: (err) => {
      setResearchError(err instanceof Error ? err.message : 'Web research failed.');
    },
  });

  const assistantMutation = useMutation({
    mutationFn: (question: string) => studioApi.askAssistant(effectiveProjectId!, question),
    onSuccess: (res, question) => {
      setAssistantError(null);
      setAssistantHistory((prev) => [...prev, { question, reply: res.reply }]);
    },
    onError: (err) => {
      setAssistantError(err instanceof Error ? err.message : 'Assistant request failed.');
    },
  });

  const bundle = bundleQuery.data?.bundle || null;
  const materials = catalogQuery.data?.materials || [];
  const templates = catalogQuery.data?.templates || [];
  const plugins = catalogQuery.data?.plugins || [];

  const navItems: Array<{ id: TopView; label: string }> = [
    { id: 'workspace', label: 'Workspace' },
    { id: 'templates', label: 'Templates' },
    { id: 'research', label: 'Research' },
    { id: 'standards', label: 'Standards' },
    { id: 'account', label: 'Account' },
  ];

  const handleStageSelect = (stageId: WorkflowStageId) => {
    setActiveStage(stageId);
    if (effectiveProjectId) {
      updateProjectMutation.mutate({ workflowStage: stageId });
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('workspace')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 text-left"
          >
            Kinetix Engineering Studio
          </button>

          {/* Zone 2: 5 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  activeView === item.id
                    ? 'border-blue-700 text-slate-900 dark:border-blue-400 dark:text-slate-100'
                    : 'border-transparent text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary CTA */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveView('templates')}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Project</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Nav Strip */}
      <div className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2 flex items-center gap-3 overflow-x-auto">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setActiveView(item.id)}
            className={`text-xs font-medium whitespace-nowrap shrink-0 px-2 py-1 rounded ${
              activeView === item.id
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-5 space-y-5">
        {bannerNotice && (
          <div className="rounded-md border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 px-3.5 py-2 text-xs text-blue-900 dark:text-blue-100 flex items-center justify-between gap-2">
            <span>{bannerNotice}</span>
            <button
              type="button"
              onClick={() => setBannerNotice(null)}
              className="font-medium hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {activeView === 'templates' && (
          <TemplatesGalleryView
            templates={templates}
            materials={materials}
            onCreateFromTemplate={(name, templateId, materialId) =>
              createProjectMutation.mutate({ name, templateId, materialId })
            }
          />
        )}

        {activeView === 'standards' && (
          <StandardsReferenceView materials={materials} plugins={plugins} />
        )}

        {activeView === 'account' && <AccountAndAdminView />}

        {activeView === 'research' && bundle && (
          <ResearchAndAssistantPanel
            bundle={bundle}
            researchEntries={researchQuery.data?.entries || []}
            assistantHistory={assistantHistory}
            assistantLoading={assistantMutation.isPending}
            assistantError={assistantError}
            researchLoading={webResearchMutation.isPending}
            researchError={researchError}
            onUploadDocument={(title, content) => uploadDocMutation.mutate({ title, content })}
            onRunWebResearch={(q) => webResearchMutation.mutate(q)}
            onAskAssistant={(q) => assistantMutation.mutate(q)}
          />
        )}

        {activeView === 'workspace' && (
          <>
            {/* Workspace Control Strip: Project Selector, Discipline Preset, Theme Toggle */}
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-3">
                <div>
                  <label htmlFor="active-project-select" className="sr-only">
                    Active Engineering Project
                  </label>
                  <select
                    id="active-project-select"
                    value={effectiveProjectId || ''}
                    onChange={(e) => {
                      setActiveProjectId(e.target.value);
                      setOptimization(null);
                      setAssistantHistory([]);
                    }}
                    className="rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100"
                  >
                    {visibleProjects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.discipline})
                      </option>
                    ))}
                  </select>
                </div>

                {bundle && (
                  <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="capitalize font-medium text-slate-700 dark:text-slate-200">
                      {bundle.project.discipline}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{bundle.material.name}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">Rev v{bundle.project.activeRevision}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{bundle.cad.massProperties.massKg} kg</span>
                    <StatusStamp status={bundle.overallCalcStatus} />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {/* Discipline Preset Filter */}
                <div className="flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
                  {(['all', 'mechanical', 'structural', 'product'] as Array<Discipline | 'all'>).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setDisciplineFilter(d);
                        if (d !== 'all') {
                          const match = (projectsQuery.data?.projects || []).find((p) => p.discipline === d);
                          if (match) setActiveProjectId(match.id);
                        }
                      }}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded capitalize transition-colors whitespace-nowrap ${
                        disciplineFilter === d
                          ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                      }`}
                    >
                      {d === 'all' ? 'All Presets' : d}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowAllPanels(!showAllPanels)}
                  className={`rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    showAllPanels
                      ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950 dark:text-blue-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  {showAllPanels ? 'Guided View' : 'Show All Panels'}
                </button>

                <button
                  type="button"
                  onClick={toggleDarkMode}
                  aria-label="Toggle Light/Dark theme"
                  className="rounded-md border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {bundleQuery.isLoading && (
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-sm text-slate-500">
                Loading parametric engineering workspace...
              </div>
            )}

            {bundle && (
              <>
                {/* Guided 6-Stage Workflow Tracker */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                    {bundle.workflow.map((st, idx) => {
                      const isCurrent = activeStage === st.id;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => handleStageSelect(st.id)}
                          className={`text-left rounded-md border px-3 py-2 transition-colors ${
                            isCurrent
                              ? 'border-blue-600 bg-blue-50/70 dark:border-blue-500 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              0{idx + 1}
                            </span>
                            {st.hasWarnings ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            ) : st.completed ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
                            {st.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                            {st.nextActionHint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Primary 3D CAD Viewport — Dominant Visual Anchor */}
                <CadViewport3D
                  cad={bundle.cad}
                  material={bundle.material}
                  interference={bundle.interference}
                  simulation={bundle.simulation}
                />

                {/* Stage-Driven Panels (Calm & Focused) */}
                {(showAllPanels || activeStage === 'setup') && (
                  <SetupSpecsPanel
                    bundle={bundle}
                    materials={materials}
                    onUpdateProject={(patch) => updateProjectMutation.mutate(patch)}
                  />
                )}

                {(showAllPanels || activeStage === 'sketch') && (
                  <div className="space-y-4">
                    <Sketch2DStudio cad={bundle.cad} />
                    <ParametersAndAssembliesPanel
                      bundle={bundle}
                      onUpdateParams={handleDebouncedParams}
                    />
                  </div>
                )}

                {(showAllPanels || activeStage === 'calculations') && (
                  <CalculationsPanel
                    bundle={bundle}
                    onRunLoggedEval={() => evaluateMutation.mutate()}
                    evaluating={evaluateMutation.isPending}
                  />
                )}

                {(showAllPanels || activeStage === 'simulation') && (
                  <SimulationAndAlternativesPanel
                    bundle={bundle}
                    alternatives={alternativesQuery.data?.alternatives || []}
                    optimization={optimization}
                    optimizing={optimizeMutation.isPending}
                    onRunOptimize={() => optimizeMutation.mutate()}
                    onApplyOptimized={(p) => {
                      updateProjectMutation.mutate({ params: p });
                      setBannerNotice('Applied deterministic optimizer dimensions.');
                    }}
                    onSaveAlternative={(name, notes) =>
                      saveAlternativeMutation.mutate({ name, notes })
                    }
                    onPromoteAlternative={(altId) => promoteAlternativeMutation.mutate(altId)}
                    onDeleteAlternative={(altId) => deleteAlternativeMutation.mutate(altId)}
                  />
                )}

                {(showAllPanels || activeStage === 'manufacturing') && (
                  <ManufacturingAndStandardsPanel
                    bundle={bundle}
                    revisions={revisionsQuery.data?.revisions || []}
                    onCommitRevision={(summary) => commitRevisionMutation.mutate(summary)}
                    onRestoreRevision={(revId) => restoreRevisionMutation.mutate(revId)}
                  />
                )}

                {(showAllPanels || activeStage === 'export') && (
                  <div className="space-y-4">
                    <ExportDeliverablesPanel bundle={bundle} />
                    <ResearchAndAssistantPanel
                      bundle={bundle}
                      researchEntries={researchQuery.data?.entries || []}
                      assistantHistory={assistantHistory}
                      assistantLoading={assistantMutation.isPending}
                      assistantError={assistantError}
                      researchLoading={webResearchMutation.isPending}
                      researchError={researchError}
                      onUploadDocument={(title, content) =>
                        uploadDocMutation.mutate({ title, content })
                      }
                      onRunWebResearch={(q) => webResearchMutation.mutate(q)}
                      onAskAssistant={(q) => assistantMutation.mutate(q)}
                    />
                  </div>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
