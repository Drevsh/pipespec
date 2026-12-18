import { useEffect, useRef } from 'react';
import { createInitialPipelineState } from '../data/starterLibrary';
import type {
  CanvasAnnotations,
  CanvasStation,
  ExportHarnessPreset,
  PipelineEdge,
  PipelineState,
  WorkflowConfig,
} from '../types/pipeline';
import { isValidHarnessPreset } from '../utils/harnessPresets';
import { migrateWorkspacePayload } from '../utils/workspaceMigrations';
import { normalizeCanvasAnnotations } from '../utils/canvasAnnotations';
import { NetworkPolicyError } from '../utils/networkPolicy';
import { getActiveWorkflowRecord, type SavedWorkflowRecord } from '../utils/workspaceStore';

const LEGACY_STORAGE_KEY = 'pipespec_pipeline_state_v1';
const LEGACY_WORKSPACE_STORAGE_KEY = 'pipespec_workspace_v2';
const CURRENT_WORKFLOW_STORAGE_KEY = 'pipespec_current_workflow_v3';
const THEME_STORAGE_KEY = 'pipespec_theme';
const HARNESS_STORAGE_KEY = 'pipespec_export_harness';
const PANEL_LAYOUT_STORAGE_KEY = 'pipespec_panel_layout_v1';

/**
 * Local browser persistence covers the user's current workflow graph and visual annotations.
 * Shared catalog resources and published workflows live in the shared PostgreSQL database.
 */
export interface LocalCurrentWorkflowDraft {
  id: string;
  updatedAt: string;
  workflow: WorkflowConfig;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  canvasAnnotations?: CanvasAnnotations;
}

export function loadInitialPanelLayout(): { left: boolean; right: boolean } {
  try {
    const raw = localStorage.getItem(PANEL_LAYOUT_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<{ left: boolean; right: boolean }>;
      return {
        left: typeof parsed.left === 'boolean' ? parsed.left : true,
        right: typeof parsed.right === 'boolean' ? parsed.right : true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return { left: true, right: true };
}

export function loadInitialHarness(): ExportHarnessPreset {
  try {
    const saved = localStorage.getItem(HARNESS_STORAGE_KEY);
    if (isValidHarnessPreset(saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'opencode';
}

export function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', saved === 'dark');
      }
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function serializeCurrentWorkflowDraft(
  activeWorkflowId: string,
  state: PipelineState,
): string {
  const draft: LocalCurrentWorkflowDraft = {
    id: activeWorkflowId || 'wf-local-draft',
    updatedAt: new Date().toISOString(),
    workflow: state.workflow,
    stations: state.stations,
    edges: state.edges,
    canvasAnnotations: normalizeCanvasAnnotations(state.canvasAnnotations, state.stations),
  };
  return JSON.stringify(draft);
}

/**
 * Loads ONLY the single current working workflow from localStorage.
 * Migrates seamlessly from older v2/v1 keys if present, keeping only the active workflow.
 */
export function loadLocalCurrentWorkflow(): SavedWorkflowRecord {
  const starter = createInitialPipelineState();

  try {
    const rawCurrent = localStorage.getItem(CURRENT_WORKFLOW_STORAGE_KEY);
    if (rawCurrent) {
      const parsed = JSON.parse(rawCurrent) as Partial<LocalCurrentWorkflowDraft>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        parsed.workflow &&
        Array.isArray(parsed.stations) &&
        Array.isArray(parsed.edges)
      ) {
        return {
          id: typeof parsed.id === 'string' && parsed.id ? parsed.id : 'wf-local-draft',
          updatedAt:
            typeof parsed.updatedAt === 'string' && parsed.updatedAt
              ? parsed.updatedAt
              : new Date().toISOString(),
          state: {
            workflow: parsed.workflow,
            stations: parsed.stations,
            edges: parsed.edges,
            canvasAnnotations: normalizeCanvasAnnotations(parsed.canvasAnnotations, parsed.stations),
            definitions: starter.definitions,
            mcpServers: starter.mcpServers,
          },
        };
      }
    }

    // One-time migration: extract only the active workflow from legacy storage keys
    const legacyWorkspaceRaw = localStorage.getItem(LEGACY_WORKSPACE_STORAGE_KEY);
    if (legacyWorkspaceRaw) {
      const migrated = migrateWorkspacePayload(JSON.parse(legacyWorkspaceRaw));
      if (migrated) {
        const active = getActiveWorkflowRecord(migrated);
        return {
          id: active.id,
          updatedAt: active.updatedAt,
          state: {
            workflow: active.state.workflow,
            stations: active.state.stations,
            edges: active.state.edges,
            canvasAnnotations: normalizeCanvasAnnotations(
              active.state.canvasAnnotations,
              active.state.stations,
            ),
            definitions: starter.definitions,
            mcpServers: starter.mcpServers,
          },
        };
      }
    }

    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const migrated = migrateWorkspacePayload(JSON.parse(legacyRaw));
      if (migrated) {
        const active = getActiveWorkflowRecord(migrated);
        return {
          id: active.id,
          updatedAt: active.updatedAt,
          state: {
            workflow: active.state.workflow,
            stations: active.state.stations,
            edges: active.state.edges,
            canvasAnnotations: normalizeCanvasAnnotations(
              active.state.canvasAnnotations,
              active.state.stations,
            ),
            definitions: starter.definitions,
            mcpServers: starter.mcpServers,
          },
        };
      }
    }
  } catch (error) {
    if (error instanceof NetworkPolicyError) throw error;
    // fallback to starter workflow
  }

  return {
    id: 'wf-default',
    updatedAt: new Date().toISOString(),
    state: starter,
  };
}

export function clearStoredLayoutAndHarness(): void {
  try {
    localStorage.removeItem(PANEL_LAYOUT_STORAGE_KEY);
    localStorage.removeItem(HARNESS_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

/**
 * Persists export harness, panel layout, resolved dark-mode class, and the active workflow
 * graph and canvas annotations to `localStorage` with debounce + unload flush.
 */
export function useWorkspacePersistence(params: {
  activeWorkflowId: string;
  currentState: PipelineState;
  theme: 'light' | 'dark';
  exportHarness: ExportHarnessPreset;
  panelLayout: { left: boolean; right: boolean };
}) {
  const { activeWorkflowId, currentState, theme, exportHarness, panelLayout } = params;
  const latestRef = useRef({ activeWorkflowId, currentState });
  latestRef.current = { activeWorkflowId, currentState };

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(HARNESS_STORAGE_KEY, exportHarness);
    } catch {
      // ignore storage quota failures
    }
  }, [exportHarness]);

  useEffect(() => {
    try {
      localStorage.setItem(PANEL_LAYOUT_STORAGE_KEY, JSON.stringify(panelLayout));
    } catch {
      // ignore storage quota failures
    }
  }, [panelLayout]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          CURRENT_WORKFLOW_STORAGE_KEY,
          serializeCurrentWorkflowDraft(
            latestRef.current.activeWorkflowId,
            latestRef.current.currentState,
          ),
        );
        // Clean up legacy full-workspace keys so local storage only holds the current workflow
        localStorage.removeItem(LEGACY_WORKSPACE_STORAGE_KEY);
        localStorage.removeItem(LEGACY_STORAGE_KEY);
      } catch {
        // ignore storage quota failures
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [activeWorkflowId, currentState]);

  useEffect(() => {
    const flush = () => {
      try {
        localStorage.setItem(
          CURRENT_WORKFLOW_STORAGE_KEY,
          serializeCurrentWorkflowDraft(
            latestRef.current.activeWorkflowId,
            latestRef.current.currentState,
          ),
        );
      } catch {
        // ignore storage quota failures
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, []);
}
