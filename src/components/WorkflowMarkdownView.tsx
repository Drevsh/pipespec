import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { ExportHarnessPreset, WorkflowConfig } from '../types/pipeline';
import { HARNESS_PRESETS } from '../utils/harnessPresets';
import { downloadSingleMarkdown, formatBytes } from '../utils/zipExporter';

interface WorkflowMarkdownViewProps {
  workflow: WorkflowConfig;
  harness: ExportHarnessPreset;
  onChangeHarness: (harness: ExportHarnessPreset) => void;
  generatedMarkdown: string;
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
  stationCount,
  edgeCount,
  onUpdateWorkflow,
  onOpenExport,
}: WorkflowMarkdownViewProps) {
  const [copied, setCopied] = useState(false);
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
    <main className="flex-1 overflow-y-auto lg:overflow-hidden bg-slate-50 dark:bg-slate-950 grid grid-cols-1 lg:grid-cols-12">
      {/* Left config column */}
      <section className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 lg:overflow-y-auto p-5 sm:p-6 space-y-5">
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
              Pipeline Title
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

      {/* Right full markdown output */}
      <section className="lg:col-span-8 flex flex-col min-h-0">
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
              WORKFLOW.md
            </span>
            <div
              role="radiogroup"
              aria-label="Preview paths for target harness"
              className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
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
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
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

        <pre className="flex-1 overflow-auto p-6 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words select-text">
          {generatedMarkdown}
        </pre>
      </section>
    </main>
  );
}
