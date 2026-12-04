import { create } from 'zustand';
import type { AuthUser, Discipline, WorkflowStageId } from '../../shared/types.ts';

export type TopView = 'workspace' | 'templates' | 'research' | 'standards' | 'account';
export type ViewportVisualMode = 'shaded_edges' | 'wireframe' | 'xray' | 'stress_heatmap';
export type SectionAxis = 'off' | 'x' | 'y' | 'z';
export type CameraPreset = 'iso' | 'front' | 'top' | 'right';

interface StudioState {
  activeView: TopView;
  activeProjectId: string | null;
  disciplineFilter: Discipline | 'all';
  activeStage: WorkflowStageId;
  showAllPanels: boolean;
  darkMode: boolean;

  // 3D Viewport controls
  explodeFactor: number;
  sectionAxis: SectionAxis;
  sectionOffset: number; // -1..1 normalized
  visualMode: ViewportVisualMode;
  timelineStep: number; // 0 = show all, 1..N = playback step
  timelinePlaying: boolean;
  cameraPreset: CameraPreset;
  cameraTrigger: number;
  selectedPartId: string | null;
  dockCollapsed: boolean;

  // Auth held strictly in memory (never localStorage)
  authToken: string | null;
  authUser: AuthUser | null;

  setActiveView: (v: TopView) => void;
  setActiveProjectId: (id: string | null) => void;
  setDisciplineFilter: (d: Discipline | 'all') => void;
  setActiveStage: (s: WorkflowStageId) => void;
  setShowAllPanels: (b: boolean) => void;
  toggleDarkMode: () => void;

  setExplodeFactor: (v: number) => void;
  setSectionAxis: (a: SectionAxis) => void;
  setSectionOffset: (v: number) => void;
  setVisualMode: (m: ViewportVisualMode) => void;
  setTimelineStep: (s: number) => void;
  setTimelinePlaying: (p: boolean) => void;
  triggerCameraPreset: (p: CameraPreset) => void;
  setSelectedPartId: (id: string | null) => void;
  setDockCollapsed: (c: boolean) => void;

  setAuth: (user: AuthUser | null, token: string | null) => void;
}

const initialDark =
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark');

export const useStudioStore = create<StudioState>((set) => ({
  activeView: 'workspace',
  activeProjectId: null,
  disciplineFilter: 'all',
  activeStage: 'sketch',
  showAllPanels: false,
  darkMode: initialDark,

  explodeFactor: 0,
  sectionAxis: 'off',
  sectionOffset: 0,
  visualMode: 'shaded_edges',
  timelineStep: 0,
  timelinePlaying: false,
  cameraPreset: 'iso',
  cameraTrigger: 0,
  selectedPartId: null,
  dockCollapsed: false,

  authToken: null,
  authUser: null,

  setActiveView: (activeView) => set({ activeView }),
  setActiveProjectId: (activeProjectId) =>
    set({ activeProjectId, selectedPartId: null, timelineStep: 0, timelinePlaying: false }),
  setDisciplineFilter: (disciplineFilter) => set({ disciplineFilter }),
  setActiveStage: (activeStage) => set({ activeStage }),
  setShowAllPanels: (showAllPanels) => set({ showAllPanels }),
  toggleDarkMode: () =>
    set((s) => {
      const next = !s.darkMode;
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', next);
        document.documentElement.style.colorScheme = next ? 'dark' : 'light';
        try {
          localStorage.setItem('kinetix-theme', next ? 'dark' : 'light');
        } catch {
          // ignore storage errors
        }
      }
      return { darkMode: next };
    }),

  setExplodeFactor: (explodeFactor) => set({ explodeFactor }),
  setSectionAxis: (sectionAxis) => set({ sectionAxis }),
  setSectionOffset: (sectionOffset) => set({ sectionOffset }),
  setVisualMode: (visualMode) => set({ visualMode }),
  setTimelineStep: (timelineStep) => set({ timelineStep }),
  setTimelinePlaying: (timelinePlaying) => set({ timelinePlaying }),
  triggerCameraPreset: (cameraPreset) =>
    set((s) => ({ cameraPreset, cameraTrigger: s.cameraTrigger + 1 })),
  setSelectedPartId: (selectedPartId) => set({ selectedPartId }),
  setDockCollapsed: (dockCollapsed) => set({ dockCollapsed }),

  setAuth: (authUser, authToken) => set({ authUser, authToken }),
}));
