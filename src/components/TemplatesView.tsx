import { useRef, useState } from 'react';
import { ArrowRight, FileJson, Plus, PlusSquare, Terminal } from 'lucide-react';
import { PIPELINE_PRESETS, type PipelinePreset } from '../data/starterLibrary';
import type { WorkflowHarness } from '../types/pipeline';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';

interface TemplatesViewProps {
  activeHarness: WorkflowHarness;
  onLoadPreset: (preset: PipelinePreset, targetHarness: WorkflowHarness) => void;
  onOpenNewWorkflow: (initialPresetId?: string | 'blank', initialHarness?: WorkflowHarness) => void;
  onImportPipelineJson: (file: File) => void;
}

export function TemplatesView({
  activeHarness,
  onLoadPreset,
  onOpenNewWorkflow,
  onImportPipelineJson,
}: TemplatesViewProps) {
  const [selectedHarness, setSelectedHarness] = useState<WorkflowHarness>(activeHarness);
  const jsonInputRef = useRef<HTMLInputElement>(null);

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Pipeline Templates
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Choose OpenCode or GitHub / Claude, then load a pre-wired template, create a new workflow, or restore a <code className="font-mono text-xs">pipeline.json</code>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onOpenNewWorkflow('blank', selectedHarness)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            New Workflow
          </button>
        </div>

        {/* Target Harness Selector Bar */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Terminal className="w-4 h-4 text-blue-700 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Target Harness for New Workflows &amp; Templates
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                Templates wire only {getWorkflowHarnessLabel(selectedHarness)}-conforming agents and skills, and the editor filters out incompatible ones.
              </p>
            </div>
          </div>

          <div
            role="radiogroup"
            aria-label="Template target harness"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md shrink-0 self-start sm:self-center"
          >
            {(['opencode', 'github-claude'] as const).map((harness) => {
              const active = selectedHarness === harness;
              return (
                <button
                  key={harness}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setSelectedHarness(harness)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {getWorkflowHarnessLabel(harness)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PIPELINE_PRESETS.map((preset) => {
            const sample = preset.build(selectedHarness);
            return (
              <div
                key={preset.id}
                className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {getWorkflowHarnessLabel(selectedHarness)} · {sample.stations.length} stations ·{' '}
                    {sample.edges.length} edges
                  </div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    {preset.name}
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {preset.description}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate">
                    {sample.stations.map((s) => s.label).join(' → ')}
                  </span>
                  <button
                    type="button"
                    onClick={() => onLoadPreset(preset, selectedHarness)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0 ml-3"
                  >
                    Load Template
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Start Blank Pipeline
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Create a fresh workflow for OpenCode or GitHub / Claude while keeping your markdown library intact.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenNewWorkflow('blank', selectedHarness)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
              Blank Canvas
            </button>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Restore pipeline.json
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Import a previously exported graph layout and workflow configuration.
              </p>
            </div>
            <button
              type="button"
              onClick={() => jsonInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <FileJson className="w-3.5 h-3.5" aria-hidden="true" />
              Import JSON
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  onImportPipelineJson(file);
                  e.target.value = '';
                }
              }}
            />
          </div>
        </div>
      </div>
    </main>
  );
}
