import type { WorkflowHarness } from '../types/pipeline.ts';

export type ThemeMode = 'system' | 'light' | 'dark';

export interface CanvasDefaultPreferences {
  snapToGrid: boolean;
  showMinimap: boolean;
  showArtifactLinks: boolean;
  expandStationIo: boolean;
}

export interface UserPreferences {
  themeMode: ThemeMode;
  defaultTargetHarness: WorkflowHarness;
  canvasDefaults: CanvasDefaultPreferences;
}

export const USER_PREFERENCES_STORAGE_KEY = 'pipespec_user_preferences_v1';
export const LEGACY_THEME_STORAGE_KEY = 'pipespec_theme';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  themeMode: 'system',
  defaultTargetHarness: 'opencode',
  canvasDefaults: {
    snapToGrid: true,
    showMinimap: false,
    showArtifactLinks: false,
    expandStationIo: false,
  },
};

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export function isValidThemeMode(value: unknown): value is ThemeMode {
  return value === 'system' || value === 'light' || value === 'dark';
}

export function isValidWorkflowHarness(value: unknown): value is WorkflowHarness {
  return value === 'opencode' || value === 'github-claude';
}

export function resolveTheme(mode: ThemeMode, systemPrefersDark: boolean): 'light' | 'dark' {
  if (mode === 'dark') return 'dark';
  if (mode === 'light') return 'light';
  return systemPrefersDark ? 'dark' : 'light';
}

export function nextThemeModeFromToggle(currentResolvedTheme: 'light' | 'dark'): ThemeMode {
  return currentResolvedTheme === 'dark' ? 'light' : 'dark';
}

export function normalizeUserPreferences(raw: unknown): UserPreferences {
  if (!raw || typeof raw !== 'object') {
    return cloneDefaultPreferences();
  }
  const obj = raw as Partial<UserPreferences> & {
    canvasDefaults?: Partial<CanvasDefaultPreferences>;
  };
  const canvas: Partial<CanvasDefaultPreferences> =
    obj.canvasDefaults && typeof obj.canvasDefaults === 'object'
      ? obj.canvasDefaults
      : {};
  return {
    themeMode: isValidThemeMode(obj.themeMode)
      ? obj.themeMode
      : DEFAULT_USER_PREFERENCES.themeMode,
    defaultTargetHarness: isValidWorkflowHarness(obj.defaultTargetHarness)
      ? obj.defaultTargetHarness
      : DEFAULT_USER_PREFERENCES.defaultTargetHarness,
    canvasDefaults: {
      snapToGrid:
        typeof canvas.snapToGrid === 'boolean'
          ? canvas.snapToGrid
          : DEFAULT_USER_PREFERENCES.canvasDefaults.snapToGrid,
      showMinimap:
        typeof canvas.showMinimap === 'boolean'
          ? canvas.showMinimap
          : DEFAULT_USER_PREFERENCES.canvasDefaults.showMinimap,
      showArtifactLinks:
        typeof canvas.showArtifactLinks === 'boolean'
          ? canvas.showArtifactLinks
          : DEFAULT_USER_PREFERENCES.canvasDefaults.showArtifactLinks,
      expandStationIo:
        typeof canvas.expandStationIo === 'boolean'
          ? canvas.expandStationIo
          : DEFAULT_USER_PREFERENCES.canvasDefaults.expandStationIo,
    },
  };
}

export function cloneDefaultPreferences(): UserPreferences {
  return {
    themeMode: DEFAULT_USER_PREFERENCES.themeMode,
    defaultTargetHarness: DEFAULT_USER_PREFERENCES.defaultTargetHarness,
    canvasDefaults: { ...DEFAULT_USER_PREFERENCES.canvasDefaults },
  };
}

export function loadUserPreferences(storage: StorageLike | null | undefined): UserPreferences {
  if (!storage) return cloneDefaultPreferences();
  try {
    const raw = storage.getItem(USER_PREFERENCES_STORAGE_KEY);
    if (raw) {
      return normalizeUserPreferences(JSON.parse(raw));
    }
    const legacyTheme = storage.getItem(LEGACY_THEME_STORAGE_KEY);
    if (legacyTheme === 'dark' || legacyTheme === 'light') {
      return {
        ...cloneDefaultPreferences(),
        themeMode: legacyTheme,
      };
    }
  } catch {
    // ignore corrupted or unavailable storage
  }
  return cloneDefaultPreferences();
}

export function saveUserPreferences(
  storage: StorageLike | null | undefined,
  prefs: UserPreferences,
): UserPreferences {
  const normalized = normalizeUserPreferences(prefs);
  if (!storage) return normalized;
  try {
    storage.setItem(USER_PREFERENCES_STORAGE_KEY, JSON.stringify(normalized));
    if (normalized.themeMode === 'system') {
      storage.removeItem(LEGACY_THEME_STORAGE_KEY);
    } else {
      storage.setItem(LEGACY_THEME_STORAGE_KEY, normalized.themeMode);
    }
  } catch {
    // ignore storage quota errors
  }
  return normalized;
}

export function clearStoredUserPreferences(storage: StorageLike | null | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem(USER_PREFERENCES_STORAGE_KEY);
    storage.removeItem(LEGACY_THEME_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}
