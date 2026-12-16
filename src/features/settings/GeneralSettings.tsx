import { useState } from 'react';
import {
  Grid3X3,
  HelpCircle,
  LayoutGrid,
  Link2,
  Map as MapIcon,
  Monitor,
  Moon,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Terminal,
} from 'lucide-react';
import type { WorkflowHarness } from '../../types/pipeline';
import type {
  CanvasDefaultPreferences,
  ThemeMode,
  UserPreferences,
} from '../../utils/userPreferences';

interface GeneralSettingsProps {
  preferences: UserPreferences;
  resolvedTheme: 'light' | 'dark';
  hasSeenTour: boolean;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onChangeDefaultHarness: (harness: WorkflowHarness) => void;
  onChangeCanvasDefaults: (patch: Partial<CanvasDefaultPreferences>) => void;
  onResetLocalPreferences: () => void;
  onStartTour: () => void;
}

const THEME_OPTIONS: {
  id: ThemeMode;
  label: string;
  description: string;
  Icon: typeof Monitor;
}[] = [
  {
    id: 'system',
    label: 'System',
    description: 'Match your operating system appearance automatically.',
    Icon: Monitor,
  },
  {
    id: 'light',
    label: 'Light',
    description: 'High-contrast daylight workspace palette.',
    Icon: Sun,
  },
  {
    id: 'dark',
    label: 'Dark',
    description: 'Low-glare dark workspace palette.',
    Icon: Moon,
  },
];

const HARNESS_OPTIONS: {
  id: WorkflowHarness;
  label: string;
  description: string;
}[] = [
  {
    id: 'opencode',
    label: 'OpenCode',
    description: 'Default new workflows to OpenCode agent frontmatter and opencode.json exports.',
  },
  {
    id: 'github-claude',
    label: 'GitHub / Claude',
    description: 'Default new workflows to GitHub Copilot & Claude agent and .vscode/mcp.json exports.',
  },
];

const CANVAS_TOGGLES: {
  key: keyof CanvasDefaultPreferences;
  label: string;
  description: string;
  Icon: typeof Grid3X3;
}[] = [
  {
    key: 'snapToGrid',
    label: 'Snap stations to grid',
    description: 'Align stations to the 24px canvas grid when dragging or placing.',
    Icon: Grid3X3,
  },
  {
    key: 'showMinimap',
    label: 'Show minimap',
    description: 'Display the pipeline overview minimap when opening the editor.',
    Icon: MapIcon,
  },
  {
    key: 'showArtifactLinks',
    label: 'Show artifact dependency links',
    description: 'Overlay dashed artifact input/output connections across stations.',
    Icon: Link2,
  },
  {
    key: 'expandStationIo',
    label: 'Expand station I/O cards',
    description: 'Show declared inputs and outputs expanded on station cards by default.',
    Icon: LayoutGrid,
  },
];

export function GeneralSettings({
  preferences,
  resolvedTheme,
  hasSeenTour,
  onChangeThemeMode,
  onChangeDefaultHarness,
  onChangeCanvasDefaults,
  onResetLocalPreferences,
  onStartTour,
}: GeneralSettingsProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  return (
    <div className="space-y-6">
      {/* Appearance / Theme mode */}
      <section
        aria-labelledby="settings-appearance-heading"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="space-y-1">
          <h2
            id="settings-appearance-heading"
            className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <Sun className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            Appearance
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Choose how PipeSpec looks on this browser.
            {preferences.themeMode === 'system'
              ? ` Currently following system (${resolvedTheme}).`
              : ''}
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Appearance theme mode"
          className="grid grid-cols-1 sm:grid-cols-3 gap-2.5"
        >
          {THEME_OPTIONS.map(({ id, label, description, Icon }) => {
            const selected = preferences.themeMode === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`settings-theme-${id}`}
                onClick={() => onChangeThemeMode(id)}
                className={`text-left rounded-lg border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  selected
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  <Icon
                    className={`w-4 h-4 ${
                      selected
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {label}
                  </span>
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Default Target Harness */}
      <section
        aria-labelledby="settings-harness-heading"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="space-y-1">
          <h2
            id="settings-harness-heading"
            className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <Terminal className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            Default Target Harness
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Pre-selected harness whenever you create a new workflow. Existing workflows keep their own target harness.
          </p>
        </div>

        <div
          role="radiogroup"
          aria-label="Default target harness"
          className="grid grid-cols-1 sm:grid-cols-2 gap-2.5"
        >
          {HARNESS_OPTIONS.map(({ id, label, description }) => {
            const selected = preferences.defaultTargetHarness === id;
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                data-testid={`settings-default-harness-${id}`}
                onClick={() => onChangeDefaultHarness(id)}
                className={`text-left rounded-lg border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  selected
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40 dark:border-blue-500'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    {label}
                  </span>
                  {selected && (
                    <span className="font-mono text-[10.5px] font-medium text-blue-700 dark:text-blue-400">
                      Default
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                  {description}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Canvas Defaults */}
      <section
        aria-labelledby="settings-canvas-heading"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="space-y-1">
          <h2
            id="settings-canvas-heading"
            className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <SlidersHorizontal
              className="w-4 h-4 text-blue-700 dark:text-blue-400"
              aria-hidden="true"
            />
            Canvas Defaults
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Default editor canvas overlays and snapping behavior applied when opening the editor.
          </p>
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
          {CANVAS_TOGGLES.map(({ key, label, description, Icon }) => {
            const checked = preferences.canvasDefaults[key];
            return (
              <label
                key={key}
                className="flex items-start justify-between gap-4 px-4 py-3 bg-white dark:bg-slate-900 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <Icon
                    className="w-4 h-4 mt-0.5 text-slate-500 dark:text-slate-400 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                      {label}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {description}
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  data-testid={`settings-canvas-${key}`}
                  checked={checked}
                  onChange={(event) =>
                    onChangeCanvasDefaults({ [key]: event.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600 shrink-0"
                />
              </label>
            );
          })}
        </div>
      </section>

      {/* Reset Local Preferences & Tour */}
      <section
        aria-labelledby="settings-reset-heading"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4 shadow-xs"
      >
        <div className="space-y-1">
          <h2
            id="settings-reset-heading"
            className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2"
          >
            <RotateCcw className="w-4 h-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />
            Local Preferences &amp; Tour
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Restore appearance, default harness, canvas defaults, sidebar layout, and onboarding tour status on this browser. Your current workflow draft and shared database items are not affected.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!confirmingReset ? (
            <button
              type="button"
              data-testid="settings-reset-preferences-button"
              onClick={() => setConfirmingReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              Reset local preferences &amp; tour
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2">
              <span className="text-xs font-medium text-amber-900 dark:text-amber-200">
                Reset all local UI preferences and tour state?
              </span>
              <button
                type="button"
                data-testid="settings-reset-preferences-confirm"
                onClick={() => {
                  onResetLocalPreferences();
                  setConfirmingReset(false);
                }}
                className="px-2.5 py-1 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
              >
                Confirm reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmingReset(false)}
                className="px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded transition-colors"
              >
                Cancel
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onStartTour}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            {hasSeenTour ? 'Replay editor tour' : 'Start editor tour'}
          </button>
        </div>
      </section>
    </div>
  );
}
