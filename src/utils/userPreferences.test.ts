import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearStoredUserPreferences,
  DEFAULT_USER_PREFERENCES,
  LEGACY_THEME_STORAGE_KEY,
  loadUserPreferences,
  nextThemeModeFromToggle,
  normalizeUserPreferences,
  resolveTheme,
  saveUserPreferences,
  USER_PREFERENCES_STORAGE_KEY,
  type StorageLike,
} from './userPreferences.ts';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike & {
  dump: () => Record<string, string>;
} {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key) => (map.has(key) ? map.get(key)! : null),
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

test('loadUserPreferences returns defaults when storage is empty or malformed', () => {
  assert.deepEqual(loadUserPreferences(createMemoryStorage()), DEFAULT_USER_PREFERENCES);
  assert.deepEqual(
    loadUserPreferences(createMemoryStorage({ [USER_PREFERENCES_STORAGE_KEY]: '{bad-json' })),
    DEFAULT_USER_PREFERENCES,
  );
});

test('loadUserPreferences migrates legacy theme key when v1 preferences are absent', () => {
  const storage = createMemoryStorage({ [LEGACY_THEME_STORAGE_KEY]: 'dark' });
  const loaded = loadUserPreferences(storage);
  assert.equal(loaded.themeMode, 'dark');
  assert.equal(loaded.defaultTargetHarness, 'opencode');
  assert.deepEqual(loaded.canvasDefaults, DEFAULT_USER_PREFERENCES.canvasDefaults);
});

test('saveUserPreferences persists normalized settings and round-trips cleanly', () => {
  const storage = createMemoryStorage();
  const saved = saveUserPreferences(storage, {
    themeMode: 'dark',
    defaultTargetHarness: 'github-claude',
    canvasDefaults: {
      snapToGrid: false,
      showMinimap: true,
      showArtifactLinks: true,
      expandStationIo: true,
    },
  });
  assert.deepEqual(loadUserPreferences(storage), saved);
  assert.equal(storage.getItem(LEGACY_THEME_STORAGE_KEY), 'dark');

  saveUserPreferences(storage, { ...saved, themeMode: 'system' });
  assert.equal(storage.getItem(LEGACY_THEME_STORAGE_KEY), null);
});

test('normalizeUserPreferences ignores invalid field values and keeps valid ones', () => {
  const normalized = normalizeUserPreferences({
    themeMode: 'neon',
    defaultTargetHarness: 'github-claude',
    canvasDefaults: {
      snapToGrid: false,
      showMinimap: 'yes',
      showArtifactLinks: true,
    },
  });
  assert.equal(normalized.themeMode, 'system');
  assert.equal(normalized.defaultTargetHarness, 'github-claude');
  assert.deepEqual(normalized.canvasDefaults, {
    snapToGrid: false,
    showMinimap: false,
    showArtifactLinks: true,
    expandStationIo: false,
  });
});

test('resolveTheme and nextThemeModeFromToggle handle system, light, and dark modes', () => {
  assert.equal(resolveTheme('system', false), 'light');
  assert.equal(resolveTheme('system', true), 'dark');
  assert.equal(resolveTheme('light', true), 'light');
  assert.equal(resolveTheme('dark', false), 'dark');
  assert.equal(nextThemeModeFromToggle('light'), 'dark');
  assert.equal(nextThemeModeFromToggle('dark'), 'light');
});

test('clearStoredUserPreferences removes stored preference keys', () => {
  const storage = createMemoryStorage({
    [USER_PREFERENCES_STORAGE_KEY]: JSON.stringify(DEFAULT_USER_PREFERENCES),
    [LEGACY_THEME_STORAGE_KEY]: 'dark',
  });
  clearStoredUserPreferences(storage);
  assert.deepEqual(storage.dump(), {});
});
