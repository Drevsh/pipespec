import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { WorkflowVariable } from '../../types/pipeline';
import { downloadSingleMarkdown, formatBytes } from '../../utils/zipExporter';
import { MarkdownPreview } from '../../components/MarkdownPreview';

interface WorkflowPreviewPaneProps {
  generatedMarkdown: string;
  workflowVariables: WorkflowVariable[];
  resolveVariables: boolean;
  onToggleResolveVariables: (resolve: boolean) => void;
}

export function WorkflowPreviewPane({
  generatedMarkdown,
  workflowVariables,
  resolveVariables,
  onToggleResolveVariables,
}: WorkflowPreviewPaneProps) {
  const [copied, setCopied] = useState(false);
  const [rendered, setRendered] = useState(false);

  const mdBytes = new TextEncoder().encode(generatedMarkdown).length;
  const mdLines = generatedMarkdown.split('\n').length;

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(generatedMarkdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors in restricted frames
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0">
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/80 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
            {mdLines} lines · {formatBytes(mdBytes)}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded transition-colors whitespace-nowrap"
            >
              {copied ? (
                <>
                  <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="w-3 h-3" aria-hidden="true" />
                  Copy
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => downloadSingleMarkdown('WORKFLOW.md', generatedMarkdown)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded transition-colors whitespace-nowrap"
            >
              <Download className="w-3 h-3" aria-hidden="true" />
              .md
            </button>
          </div>
        </div>
        {workflowVariables.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200/70 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Variables preview
            </span>
            <div
              role="radiogroup"
              aria-label="Variable preview mode"
              className="inline-flex items-center gap-0.5 p-0.5 bg-slate-200/70 dark:bg-slate-800 rounded"
            >
              <button
                type="button"
                role="radio"
                aria-checked={!resolveVariables}
                onClick={() => onToggleResolveVariables(false)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                  !resolveVariables
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Template
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={resolveVariables}
                onClick={() => onToggleResolveVariables(true)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors ${
                  resolveVariables
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                Resolved
              </button>
            </div>
          </div>
        )}
      </div>

      <div role="group" aria-label="Workflow markdown display" className="flex gap-1 px-4 py-2">
        <button type="button" aria-pressed={!rendered} onClick={() => setRendered(false)} className="rounded border border-slate-200 px-2 py-1 text-xs aria-pressed:bg-slate-200 dark:border-slate-700 dark:aria-pressed:bg-slate-700">Source</button>
        <button type="button" aria-pressed={rendered} onClick={() => setRendered(true)} className="rounded border border-slate-200 px-2 py-1 text-xs aria-pressed:bg-slate-200 dark:border-slate-700 dark:aria-pressed:bg-slate-700">Preview</button>
      </div>
      {!rendered ? <pre
        data-testid="live-workflow-markdown"
        className="flex-1 min-h-0 overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50/40 dark:bg-slate-950/60 whitespace-pre-wrap break-words select-text"
      >
        {generatedMarkdown}
      </pre> : <div className="flex-1 min-h-0 overflow-auto p-4"><MarkdownPreview markdown={generatedMarkdown} /></div>}
    </div>
  );
}
