import { useState } from 'react';
import { Check, Copy, Download, FileCode2, SlidersHorizontal } from 'lucide-react';
import type { ExportHarnessPreset, WorkflowConfig } from '../types/pipeline';
import { HARNESS_PRESETS } from '../utils/harnessPresets';
import { downloadSingleMarkdown, formatBytes } from '../utils/zipExporter';
import { MarkdownPreview } from './MarkdownPreview';

interface WorkflowMarkdownViewProps {
  workflow: WorkflowConfig;
  harness: ExportHarnessPreset;
  onChangeHarness: (harness: ExportHarnessPreset) => void;
  generatedMarkdown: string;
  resolveVariables: boolean;
  onToggleResolveVariables: (resolve: boolean) => void;
  stationCount: number;
  edgeCount: number;
  onUpdateWorkflow: (patch: Partial<WorkflowConfig>) => void;
  onOpenExport: () => void;
}

export function WorkflowMarkdownView({
  workflow,
  harness,
  onChangeHarness,
  generatedMarkdown,
  resolveVariables,
  onToggleResolveVariables,
  stationCount,
  edgeCount,
  onUpdateWorkflow,
  onOpenExport,
}: WorkflowMarkdownViewProps) {
  const [copied, setCopied] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [mobilePane, setMobilePane] = useState<'preview' | 'settings'>('preview');
  const bytes = new TextEncoder().encode(generatedMarkdown).length;
  const lineCount = generatedMarkdown.split('\n').length;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(generatedMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-12 overflow-hidden bg-slate-50 dark:bg-slate-950">
      {/* Mobile & Tablet compact bar (< lg): Preview/Settings toggle + quick Copy / .md */}
      <div className="lg:hidden shrink-0 px-3 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="WORKFLOW.md mobile view"
          className="grid grid-cols-2 gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md flex-1 min-w-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'preview'}
            onClick={() => setMobilePane('preview')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              mobilePane === 'preview'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobilePane === 'settings'}
            onClick={() => setMobilePane('settings')}
            className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              mobilePane === 'settings'
                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Settings</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => downloadSingleMarkdown('WORKFLOW.md', generatedMarkdown)}
            aria-label="Download WORKFLOW.md"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            .md
          </button>
        </div>
      </div>

      {/* Left config column (Settings tab on mobile, fixed sidebar on lg+) */}
      <section
        className={`${
          mobilePane === 'settings' ? 'flex flex-col flex-1 min-h-0' : 'hidden'
        } lg:flex lg:flex-col lg:col-span-4 lg:min-h-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-y-auto p-4 sm:p-6 space-y-5`}
      >
        <div>
          <h1 className="font-display text-lg font-bold text-slate-900 dark:text-slate-100">
            Generated WORKFLOW.md
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {stationCount} stations · {edgeCount} edges · {lineCount} lines · {formatBytes(bytes)}
          </p>
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label
              htmlFor="wf-view-title"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Workflow Name
            </label>
            <input
              id="wf-view-title"
              type="text"
              value={workflow.title}
              onChange={(e) => onUpdateWorkflow({ title: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="wf-view-slug"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Workflow ID
            </label>
            <input
              id="wf-view-slug"
              type="text"
              value={workflow.slug}
              onChange={(e) => onUpdateWorkflow({ slug: e.target.value })}
              placeholder="e.g. feature-delivery-pipeline"
              className="w-full px-3 py-2 font-mono text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="wf-view-desc"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Workflow Description
            </label>
            <textarea
              id="wf-view-desc"
              rows={4}
              value={workflow.description}
              onChange={(e) => onUpdateWorkflow({ description: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
          </div>

          <div>
            <label
              htmlFor="wf-view-notes"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Agent Execution Instructions
            </label>
            <textarea
              id="wf-view-notes"
              rows={4}
              value={workflow.executionNotes}
              onChange={(e) => onUpdateWorkflow({ executionNotes: e.target.value })}
              className="w-full px-3 py-2 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            />
          </div>

          <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
            <input
              type="checkbox"
              checked={workflow.inlineDefinitions}
              onChange={(e) =>
                onUpdateWorkflow({ inlineDefinitions: e.target.checked })
              }
              className="mt-0.5 rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
            />
            <span className="text-xs text-slate-700 dark:text-slate-300 leading-snug">
              Embed full station, agent, and skill markdown inside{' '}
              <code className="font-mono text-[11px]">WORKFLOW.md</code>
            </span>
          </label>
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenExport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            Export Full Bundle (.zip)
          </button>
          <button
            type="button"
            onClick={() => downloadSingleMarkdown('WORKFLOW.md', generatedMarkdown)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
          >
            Download .md Only
          </button>
        </div>
      </section>

      {/* Right full markdown output (full-height on mobile Preview tab, 8-col pane on lg+) */}
      <section
        className={`${
          mobilePane === 'preview' ? 'flex flex-1' : 'hidden'
        } lg:flex lg:col-span-8 flex-col min-h-0`}
      >
        {/* Mobile compact single-row controls (< sm): Harness select + Vars toggle + size */}
        <div className="sm:hidden shrink-0 px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <select
              aria-label="Preview paths for target harness"
              value={harness}
              onChange={(e) => onChangeHarness(e.target.value as ExportHarnessPreset)}
              className="px-2 py-1 text-[11px] font-medium bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-100 focus:outline-none focus:border-blue-600"
            >
              {HARNESS_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.shortLabel}
                </option>
              ))}
            </select>
            <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {lineCount}L · {formatBytes(bytes)}
            </span>
          </div>

          {(workflow.variables || []).length > 0 && (
            <div
              role="radiogroup"
              aria-label="Workflow variables preview mode"
              className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded shrink-0"
            >
              <button
                type="button"
                role="radio"
                aria-checked={!resolveVariables}
                onClick={() => onToggleResolveVariables(false)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  !resolveVariables
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Template
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={resolveVariables}
                onClick={() => onToggleResolveVariables(true)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                  resolveVariables
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Resolved
              </button>
            </div>
          )}
        </div>

        {/* Tablet & Desktop full toolbar (sm+) */}
        <div className="hidden sm:flex shrink-0 px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 shrink-0">
              WORKFLOW.md
            </span>
            <div
              role="radiogroup"
              aria-label="Preview paths for target harness"
              className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md shrink-0"
            >
              {HARNESS_PRESETS.map((preset) => {
                const active = preset.id === harness;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeHarness(preset.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-blue-700 dark:bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
            {(workflow.variables || []).length > 0 && (
              <div
                role="radiogroup"
                aria-label="Workflow variables preview mode"
                className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md shrink-0"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={!resolveVariables}
                  onClick={() => onToggleResolveVariables(false)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    !resolveVariables
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Template
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={resolveVariables}
                  onClick={() => onToggleResolveVariables(true)}
                  className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap ${
                    resolveVariables
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Resolved
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                Copied to clipboard
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy Markdown
              </>
            )}
          </button>
        </div>

        <div role="group" aria-label="Workflow markdown display" className="flex gap-1 px-3 py-2 sm:px-6">
          <button type="button" aria-pressed={!rendered} onClick={() => setRendered(false)} className="rounded border border-slate-200 px-2 py-1 text-xs aria-pressed:bg-slate-200 dark:border-slate-700 dark:aria-pressed:bg-slate-700">Source</button>
          <button type="button" aria-pressed={rendered} onClick={() => setRendered(true)} className="rounded border border-slate-200 px-2 py-1 text-xs aria-pressed:bg-slate-200 dark:border-slate-700 dark:aria-pressed:bg-slate-700">Preview</button>
        </div>
        {!rendered ? <pre
          data-testid="workflow-markdown-pre"
          className="flex-1 min-h-0 overflow-auto p-3.5 sm:p-6 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words select-text"
        >
          {generatedMarkdown}
        </pre> : <div className="flex-1 min-h-0 overflow-auto p-3.5 sm:p-6"><MarkdownPreview markdown={generatedMarkdown} /></div>}
      </section>
    </main>
  );
}
