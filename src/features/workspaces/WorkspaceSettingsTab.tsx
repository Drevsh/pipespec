import type { RefObject } from 'react';
import type { CollectionHarnessPreference } from '../../types/pipeline';
import { HARNESS_PRESETS } from '../../utils/harnessPresets';

interface WorkspaceSettingsTabProps {
  hidden: boolean;
  isEditing: boolean;
  nameInputRef: RefObject<HTMLInputElement | null>;
  name: string;
  slugPreview: string;
  description: string;
  preferredHarness: CollectionHarnessPreference;
  onNameChange: (next: string) => void;
  onDescriptionChange: (next: string) => void;
  onPreferredHarnessChange: (next: CollectionHarnessPreference) => void;
}

export function WorkspaceSettingsTab({
  hidden,
  isEditing,
  nameInputRef,
  name,
  slugPreview,
  description,
  preferredHarness,
  onNameChange,
  onDescriptionChange,
  onPreferredHarnessChange,
}: WorkspaceSettingsTabProps) {
  return (
    <div
      hidden={hidden}
      role={isEditing ? 'tabpanel' : undefined}
      id={isEditing ? 'workspace-editor-panel-settings' : undefined}
      aria-labelledby={isEditing ? 'workspace-editor-tab-settings' : undefined}
      className="space-y-4"
    >
      {/* Name & Default Export Layout */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="sm:col-span-2">
          <div className="flex items-center justify-between gap-2 mb-1">
            <label
              htmlFor="collection-name-input"
              className="text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Workspace Name <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500 truncate">
              {slugPreview}.zip
            </span>
          </div>
          <input
            ref={nameInputRef}
            id="collection-name-input"
            data-testid="collection-name-input"
            type="text"
            maxLength={200}
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="e.g. Core Engineering Starter Pack"
            className="w-full px-3 py-2 text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
          />
        </div>

        <div>
          <label
            htmlFor="collection-harness-select"
            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
          >
            Default Export Layout
          </label>
          <select
            id="collection-harness-select"
            data-testid="collection-harness-select"
            value={preferredHarness}
            onChange={(e) =>
              onPreferredHarnessChange(e.target.value as CollectionHarnessPreference)
            }
            className="w-full px-2.5 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 h-[38px]"
          >
            <option value="auto">Auto (match workflows)</option>
            {HARNESS_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Description */}
      <div>
        <label
          htmlFor="collection-description-input"
          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
        >
          Description <span className="text-slate-400 font-normal">(optional)</span>
        </label>
        <textarea
          id="collection-description-input"
          data-testid="collection-description-input"
          rows={2}
          maxLength={2000}
          value={description}
          onChange={(e) => onDescriptionChange(e.target.value)}
          placeholder="Brief summary for teammates downloading this bundle"
          className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600 resize-none"
        />
      </div>

      {isEditing && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Workflows retain their own harness settings. Network policy remains controlled by Settings → Security.
        </p>
      )}
    </div>
  );
}
