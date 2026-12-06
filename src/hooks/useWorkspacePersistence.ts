import { useEffect, useRef } from 'react';
import { createInitialPipelineState } from '../data/starterLibrary';
import type { ExportHarnessPreset } from '../types/pipeline';
import { isValidHarnessPreset } from '../utils/harnessPresets';
import { migrateWorkspacePayload } from '../utils/workspaceMigrations';
import {
  createInitialWorkspace,
  serializeWorkspaceBackup,
  type WorkspaceCollection,
} from '../utils/workspaceStore';

const LEGACY_STORAGE_KEY = 'pipespec_pipeline_state_v1';
const WORKSPACE_STORAGE_KEY = 'pipespec_workspace_v2';
const THEME_STORAGE_KEY = 'pipespec_theme';
const HARNESS_STORAGE_KEY = 'pipespec_export_harness';
const PANEL_LAYOUT_STORAGE_KEY = 'pipespec_panel_layout_v1';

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

export function loadSavedWorkspace(): WorkspaceCollection {
  try {
    const rawWorkspace = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (rawWorkspace) {
      const migrated = migrateWorkspacePayload(JSON.parse(rawWorkspace));
      if (migrated) {
        return migrated;
      }
    }

    // Seamless migration from legacy single-workflow localStorage key (v0)
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      const migrated = migrateWorkspacePayload(JSON.parse(legacyRaw));
      if (migrated) {
        return migrated;
      }
    }
  } catch {
    // fallback to starter workspace
  }
  return createInitialWorkspace(createInitialPipelineState());
}

/**
 * Persists theme, export harness, panel layout, and debounced (~250ms) compact v2
 * workspace payloads to `localStorage`, flushing immediately on page unload so no
 * edits are ever lost.
 */
export function useWorkspacePersistence(params: {
  workspace: WorkspaceCollection;
  theme: 'light' | 'dark';
  exportHarness: ExportHarnessPreset;
  panelLayout: { left: boolean; right: boolean };
}) {
  const { workspace, theme, exportHarness, panelLayout } = params;
  const latestWorkspaceRef = useRef(workspace);
  latestWorkspaceRef.current = workspace;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage quota failures
    }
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
          WORKSPACE_STORAGE_KEY,
          serializeWorkspaceBackup(latestWorkspaceRef.current),
        );
      } catch {
        // ignore storage quota failures
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [workspace]);

  // Flush pending workspace changes immediately if the user reloads or closes the tab
  useEffect(() => {
    const flush = () => {
      try {
        localStorage.setItem(
          WORKSPACE_STORAGE_KEY,
          serializeWorkspaceBackup(latestWorkspaceRef.current),
        );
      } catch {
        // ignore storage quota failures
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => window.removeEventListener('beforeunload', flush);
  }, []);
}
