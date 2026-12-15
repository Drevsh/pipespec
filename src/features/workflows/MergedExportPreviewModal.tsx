import { useEffect } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  FileText,
  FolderOpen,
  Link2,
  Paperclip,
  X,
} from 'lucide-react';
import type { ExportHarnessPreset, WorkflowCollection } from '../../types/pipeline';
import { hasSafeDownloadUrl } from '../../utils/binaryFiles';
import { getHarnessPresetMeta, HARNESS_PRESETS } from '../../utils/harnessPresets';
import type { MultiWorkflowExportResult } from '../../utils/multiWorkflowExporter';
import { formatBytes } from '../../utils/zipExporter';

export interface ActivePreviewContext {
  title: string;
  harness: ExportHarnessPreset;
  result: MultiWorkflowExportResult;
  recordCount: number;
  customStem: string | undefined;
  collection: WorkflowCollection | null;
}

interface MergedExportPreviewModalProps {
  context: ActivePreviewContext;
  previewPath: string;
  includePipelineJson: boolean;
  includeBothMcp: boolean;
  copiedCollectionId: string | null;
  downloadingKey: string | null;
  onSelectPath: (path: string) => void;
  onChangeHarness: (nextHarness: ExportHarnessPreset) => void;
  onToggleIncludePipelineJson: (next: boolean) => void;
  onToggleIncludeBothMcp: (next: boolean) => void;
  onCopyCollectionLink: (col: WorkflowCollection) => void;
  onDownload: () => void;
  onClose: () => void;
}

export function MergedExportPreviewModal({
  context,
  previewPath,
  includePipelineJson,
  includeBothMcp,
  copiedCollectionId,
  downloadingKey,
  onSelectPath,
  onChangeHarness,
  onToggleIncludePipelineJson,
  onToggleIncludeBothMcp,
  onCopyCollectionLink,
  onDownload,
  onClose,
}: MergedExportPreviewModalProps) {
  const previewHarnessMeta = getHarnessPresetMeta(context.harness);
  const activePreviewEntry =
    context.result.entries.find((e) => e.path === previewPath) ||
    context.result.entries[0] ||
    null;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !downloadingKey) {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [downloadingKey, onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="merged-export-preview-title"
      data-testid="merged-export-preview-modal"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col h-[90dvh] sm:h-[82dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="merged-export-preview-title"
              className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              {context.title}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
              {context.result.summary.totalFiles} files ·{' '}
              {formatBytes(context.result.summary.totalBytes)} · {previewHarnessMeta.label}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {context.collection && (
              <button
                type="button"
                data-testid="preview-copy-link-btn"
                onClick={() => onCopyCollectionLink(context.collection!)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                {copiedCollectionId === context.collection.id ? (
                  <>
                    <Check
                      className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    Copied
                  </>
                ) : (
                  <>
                    <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Copy Link
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close merged bundle preview"
              className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Export Options Strip */}
        <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-slate-700 dark:text-slate-300">
              <span className="font-medium">Layout</span>
              <select
                data-testid="collection-preview-harness-select"
                aria-label="Preview export layout"
                value={context.harness}
                onChange={(e) => onChangeHarness(e.target.value as ExportHarnessPreset)}
                className="px-2 py-1 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded text-slate-800 dark:text-slate-200 focus:outline-none focus:border-blue-600"
              >
                {HARNESS_PRESETS.map((preset) => (
                  <option key={preset.id} value={preset.id}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includePipelineJson}
                onChange={(e) => onToggleIncludePipelineJson(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Include {context.recordCount > 1 ? 'pipelines.json' : 'pipeline.json'}
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={includeBothMcp}
                onChange={(e) => onToggleIncludeBothMcp(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
              />
              Both MCP configs
            </label>
          </div>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {previewHarnessMeta.layoutHint}
          </span>
        </div>

        {/* Harness / MCP Compatibility Warnings */}
        {(context.result.harnessMismatches.length > 0 ||
          context.result.mcpHarnessWarnings.length > 0) && (
          <div
            data-testid="preview-harness-warning"
            className="px-5 py-2 border-b border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-amber-800 dark:text-amber-300 shrink-0"
          >
            {context.result.harnessMismatches.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                {context.result.harnessMismatches.length}{' '}
                {context.result.harnessMismatches.length === 1
                  ? 'workflow targets'
                  : 'workflows target'}{' '}
                a different harness than {previewHarnessMeta.shortLabel}
              </span>
            )}
            {context.result.mcpHarnessWarnings.length > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                MCP missing {previewHarnessMeta.shortLabel} config:{' '}
                {context.result.mcpHarnessWarnings.map((w) => w.name).join(', ')}
              </span>
            )}
          </div>
        )}

        {/* File Tree & Content Viewer */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)] overflow-hidden">
          <div
            data-testid="merged-export-file-list"
            className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 overflow-y-auto bg-slate-50/50 dark:bg-slate-950/30 p-2 space-y-0.5 max-h-44 md:max-h-none"
          >
            {context.result.entries.map((entry) => {
              const selected = entry.path === activePreviewEntry?.path;
              return (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => onSelectPath(entry.path)}
                  className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono flex items-center justify-between gap-2 transition-colors ${
                    selected
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                    {entry.isBinary || entry.category === 'asset' ? (
                      <Paperclip className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : entry.path.includes('/') ? (
                      <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{entry.path}</span>
                  </span>
                  <span className="text-[10.5px] tabular-nums text-slate-400 shrink-0">
                    {formatBytes(entry.sizeBytes)}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-slate-900">
            {activePreviewEntry && (
              <>
                <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                  <code className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                    {activePreviewEntry.path}
                  </code>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400">
                    {formatBytes(activePreviewEntry.sizeBytes)}
                  </span>
                </div>
                {activePreviewEntry.isBinary ? (
                  <div className="flex-1 overflow-auto p-6 flex flex-col items-start gap-4 text-xs text-slate-700 dark:text-slate-300">
                    <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <Paperclip
                        className="w-4 h-4 text-blue-700 dark:text-blue-400"
                        aria-hidden="true"
                      />
                      <span>Binary / Attached Asset</span>
                    </div>
                    <dl className="grid grid-cols-[110px_1fr] gap-y-2 gap-x-3 w-full text-xs">
                      <dt className="text-slate-500 dark:text-slate-400">Archive Path</dt>
                      <dd className="font-mono text-slate-900 dark:text-slate-100 break-all">
                        {activePreviewEntry.path}
                      </dd>
                      <dt className="text-slate-500 dark:text-slate-400">MIME Type</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200">
                        {activePreviewEntry.mimeType || 'application/octet-stream'}
                      </dd>
                      <dt className="text-slate-500 dark:text-slate-400">File Size</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatBytes(activePreviewEntry.sizeBytes)}
                      </dd>
                      <dt className="text-slate-500 dark:text-slate-400">Agent Notes</dt>
                      <dd className="text-slate-700 dark:text-slate-300 leading-relaxed">
                        {activePreviewEntry.description ||
                          'No description provided. Listed in WORKFLOW.md with archive path, type, and size.'}
                      </dd>
                    </dl>
                    {hasSafeDownloadUrl(activePreviewEntry.downloadUrl) && (
                      <a
                        href={activePreviewEntry.downloadUrl}
                        download={activePreviewEntry.path.split('/').pop()}
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        Download File Directly
                      </a>
                    )}
                  </div>
                ) : (
                  <pre
                    data-testid="merged-export-file-content"
                    className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words"
                  >
                    {activePreviewEntry.content}
                  </pre>
                )}
              </>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-end gap-2 shrink-0 rounded-b-lg">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md"
          >
            Close
          </button>
          <button
            type="button"
            data-testid="merged-preview-download-btn"
            disabled={downloadingKey !== null}
            onClick={onDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            {context.collection ? 'Download Workspace .zip' : 'Download Merged .zip'}
          </button>
        </div>
      </div>
    </div>
  );
}
