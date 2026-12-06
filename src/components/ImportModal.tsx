import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  ClipboardPaste,
  FileCode2,
  FolderUp,
  Layers,
  Upload,
  X,
} from 'lucide-react';
import type { WorkflowHarness } from '../types/pipeline';
import {
  parsePastedImportContent,
  parseUploadedImportFiles,
  type ImportSourceKind,
  type ParsedImportBundle,
} from '../utils/bundleImporter';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';

export type ImportCommitMode = 'new-workflow' | 'merge-library' | 'restore-workspace';

interface ImportModalProps {
  activeHarness: WorkflowHarness;
  onCommitImport: (
    bundle: ParsedImportBundle,
    mode: ImportCommitMode,
    targetHarness: WorkflowHarness,
  ) => void;
  onClose: () => void;
}

const SOURCE_LABELS: Record<ImportSourceKind, string> = {
  'pipespec-bundle': 'PipeSpec Export Bundle (.zip)',
  'harness-repo': 'Harness Repository Folder / Archive',
  'workspace-backup': 'PipeSpec Workspace Backup (.json)',
  'pipeline-json': 'Pipeline Graph Snapshot (.json)',
  'mcp-config': 'MCP Server Config (.json)',
  'workflow-markdown': 'WORKFLOW.md Specification',
  'markdown-files': 'Markdown Definitions (.md)',
};

export function ImportModal({
  activeHarness,
  onCommitImport,
  onClose,
}: ImportModalProps) {
  const [inputTab, setInputTab] = useState<'upload' | 'paste'>('upload');
  const [pastedText, setPastedText] = useState('');
  const [bundle, setBundle] = useState<ParsedImportBundle | null>(null);
  const [mode, setMode] = useState<ImportCommitMode>('new-workflow');
  const [targetHarness, setTargetHarness] = useState<WorkflowHarness>(activeHarness);
  const [error, setError] = useState<string | null>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const applyParsedBundle = (parsed: ParsedImportBundle) => {
    setBundle(parsed);
    setTargetHarness(parsed.detectedHarness);
    if (parsed.sourceKind === 'workspace-backup') {
      setMode('restore-workspace');
    } else if (
      (parsed.sourceKind === 'markdown-files' || parsed.sourceKind === 'mcp-config') &&
      (!parsed.stations || parsed.stations.length === 0)
    ) {
      setMode('merge-library');
    } else {
      setMode('new-workflow');
    }
  };

  const handleFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setIsParsing(true);
    setError(null);
    try {
      const parsed = await parseUploadedImportFiles(files);
      applyParsedBundle(parsed);
    } catch (err) {
      setBundle(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not read the selected file(s).',
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleParsePasted = () => {
    setError(null);
    try {
      const parsed = parsePastedImportContent(pastedText);
      applyParsedBundle(parsed);
    } catch (err) {
      setBundle(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not parse the pasted markdown or JSON.',
      );
    }
  };

  const stationDefCount = bundle?.definitions.filter((d) => d.kind === 'station').length ?? 0;
  const agentDefCount = bundle?.definitions.filter((d) => d.kind === 'agent').length ?? 0;
  const skillDefCount = bundle?.definitions.filter((d) => d.kind === 'skill').length ?? 0;
  const workflowDefCount = bundle?.definitions.filter((d) => d.kind === 'workflow').length ?? 0;
  const mcpServerCount = bundle?.mcpServers?.length ?? 0;

  const canCreateNewWorkflow =
    bundle !== null &&
    bundle.sourceKind !== 'workspace-backup' &&
    bundle.sourceKind !== 'mcp-config' &&
    (Boolean(bundle.workflow) ||
      (bundle.stations && bundle.stations.length > 0) ||
      bundle.sourceKind === 'harness-repo' ||
      bundle.sourceKind === 'pipespec-bundle' ||
      bundle.sourceKind === 'pipeline-json');

  const canMergeLibrary =
    bundle !== null &&
    bundle.sourceKind !== 'workspace-backup' &&
    (bundle.definitions.length > 0 || mcpServerCount > 0);

  const handleConfirm = () => {
    if (!bundle) return;
    onCommitImport(bundle, mode, targetHarness);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col max-h-[92dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="import-modal-title"
              className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              Import Pipeline, Bundle, or Harness Folder
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Load exported <code className="font-mono text-[11px]">.zip</code> bundles,{' '}
              <code className="font-mono text-[11px]">.opencode</code> /{' '}
              <code className="font-mono text-[11px]">.claude</code> /{' '}
              <code className="font-mono text-[11px]">.github</code> folders,{' '}
              <code className="font-mono text-[11px]">WORKFLOW.md</code>, or JSON backups.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import dialog"
            className="inline-flex items-center justify-center w-9 h-9 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Input source mode switcher */}
          <div
            role="tablist"
            aria-label="Import input method"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-md"
          >
            <button
              type="button"
              role="tab"
              aria-selected={inputTab === 'upload'}
              onClick={() => {
                setInputTab('upload');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                inputTab === 'upload'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Files / .zip / Folder
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={inputTab === 'paste'}
              onClick={() => {
                setInputTab('paste');
                setError(null);
              }}
              className={`inline-flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                inputTab === 'paste'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
              Paste Markdown / JSON
            </button>
          </div>

          {inputTab === 'upload' ? (
            /* Dropzone */
            <div
              data-testid="import-dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingOver(true);
              }}
              onDragLeave={() => setIsDraggingOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDraggingOver(false);
                if (e.dataTransfer.files?.length) {
                  void handleFiles(e.dataTransfer.files);
                }
              }}
              className={`rounded-lg border-2 border-dashed p-5 text-center transition-colors ${
                isDraggingOver
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                  : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-950/40'
              }`}
            >
              <Archive
                className="w-7 h-7 mx-auto text-slate-400 dark:text-slate-500 mb-2"
                aria-hidden="true"
              />
              <p className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                {isParsing
                  ? 'Inspecting files in browser...'
                  : 'Drop a .zip archive, pipeline.json, WORKFLOW.md, or .md files here'}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                Everything is parsed locally in your browser — nothing is uploaded to a server.
              </p>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  Choose .zip / .json / .md
                </button>
                <button
                  type="button"
                  onClick={() => folderInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                >
                  <FolderUp className="w-3.5 h-3.5" aria-hidden="true" />
                  Select Folder
                </button>
              </div>

              <input
                ref={fileInputRef}
                data-testid="import-file-input"
                type="file"
                accept=".zip,.json,.md,.markdown"
                multiple
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
              <input
                ref={folderInputRef}
                data-testid="import-folder-input"
                type="file"
                multiple
                {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    void handleFiles(e.target.files);
                    e.target.value = '';
                  }
                }}
              />
            </div>
          ) : (
            /* Direct Paste Input */
            <div className="space-y-2.5">
              <label
                htmlFor="import-paste-textarea"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Paste <code className="font-mono text-[11px]">WORKFLOW.md</code>, a station/agent/skill{' '}
                <code className="font-mono text-[11px]">.md</code> file, or{' '}
                <code className="font-mono text-[11px]">pipeline.json</code>
              </label>
              <textarea
                id="import-paste-textarea"
                data-testid="import-paste-textarea"
                rows={7}
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  setError(null);
                }}
                placeholder={`---\nname: "My Workflow"\ntarget_harness: opencode\n---\n\n\`\`\`mermaid\nflowchart LR\n  intake["Intake"] -->|"spec.md"| build["Build"]\n\`\`\``}
                className="w-full p-3 font-mono text-xs leading-relaxed bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-blue-600"
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Parsed locally in your browser.
                </span>
                <button
                  type="button"
                  disabled={!pastedText.trim()}
                  onClick={handleParsePasted}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-40 disabled:pointer-events-none rounded-md transition-colors whitespace-nowrap"
                >
                  Parse Pasted Content
                </button>
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3 rounded-md border border-red-200 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-xs text-red-700 dark:text-red-300 flex items-start gap-2"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {/* Parsed Bundle Preview */}
          {bundle && (
            <div
              data-testid="import-preview-summary"
              className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800"
            >
              <div className="p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0"
                      aria-hidden="true"
                    />
                    <span className="font-display text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {bundle.workflow?.title || bundle.sourceLabel}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                    {SOURCE_LABELS[bundle.sourceKind]}
                  </span>
                </div>

                {bundle.workspaceBackup ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                    {bundle.workspaceBackup.workflows.length} saved workflow(s) ready to restore.
                  </p>
                ) : (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {bundle.stations && (
                      <span>{bundle.stations.length} canvas stations</span>
                    )}
                    {bundle.edges && <span>{bundle.edges.length} edges</span>}
                    {stationDefCount > 0 && <span>{stationDefCount} station .md</span>}
                    {agentDefCount > 0 && <span>{agentDefCount} agents</span>}
                    {skillDefCount > 0 && <span>{skillDefCount} skills</span>}
                    {workflowDefCount > 0 && <span>{workflowDefCount} policies</span>}
                    {mcpServerCount > 0 && (
                      <span>
                        {mcpServerCount} MCP server{mcpServerCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                )}

                {bundle.warnings.length > 0 && (
                  <div className="pt-2 space-y-1">
                    {bundle.warnings.slice(0, 3).map((warn, i) => (
                      <p
                        key={i}
                        className="text-[11px] text-amber-700 dark:text-amber-400 flex items-start gap-1.5"
                      >
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>{warn}</span>
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Target Harness + Import Action */}
              {bundle.sourceKind !== 'workspace-backup' && (
                <div className="p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Target AI Harness
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="Imported workflow target harness"
                      className="inline-flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md self-start sm:self-auto"
                    >
                      {(['opencode', 'github-claude'] as const).map((h) => {
                        const active = targetHarness === h;
                        return (
                          <button
                            key={h}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            onClick={() => setTargetHarness(h)}
                            className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                              active
                                ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-2xs'
                                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                            }`}
                          >
                            {getWorkflowHarnessLabel(h)}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Import Destination
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {canCreateNewWorkflow && (
                        <button
                          type="button"
                          onClick={() => setMode('new-workflow')}
                          className={`p-3 rounded-md border text-left transition-colors ${
                            mode === 'new-workflow'
                              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <Layers className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                            Add as New Workflow
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            Creates a new saved workflow in your local workspace without overwriting existing ones.
                          </p>
                        </button>
                      )}

                      {canMergeLibrary && (
                        <button
                          type="button"
                          onClick={() => setMode('merge-library')}
                          className={`p-3 rounded-md border text-left transition-colors ${
                            mode === 'merge-library'
                              ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/40'
                              : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                            <FileCode2 className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                            Merge into Active Library
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                            Adds or updates{' '}
                            {[
                              bundle.definitions.length > 0
                                ? `${bundle.definitions.length} markdown file(s)`
                                : null,
                              mcpServerCount > 0
                                ? `${mcpServerCount} MCP server(s)`
                                : null,
                            ]
                              .filter(Boolean)
                              .join(' and ')}{' '}
                            inside your current workflow.
                          </p>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Detected Files Preview */}
              {bundle.filePaths.length > 0 && (
                <div className="p-4">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-2">
                    Detected Files ({bundle.filePaths.length})
                  </div>
                  <ul className="max-h-32 overflow-y-auto space-y-1 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                    {bundle.filePaths.slice(0, 30).map((fp) => (
                      <li key={fp} className="truncate">
                        {fp}
                      </li>
                    ))}
                    {bundle.filePaths.length > 30 && (
                      <li className="text-slate-400 dark:text-slate-500">
                        + {bundle.filePaths.length - 30} more files
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!bundle || isParsing}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-40 disabled:pointer-events-none rounded-md transition-colors whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            {mode === 'restore-workspace'
              ? 'Restore Workspace'
              : mode === 'merge-library'
                ? 'Import to Library'
                : 'Import Workflow'}
          </button>
        </div>
      </div>
    </div>
  );
}
