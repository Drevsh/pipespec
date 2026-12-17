import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  FolderOpen,
  Paperclip,
  Server,
  X,
} from 'lucide-react';
import type { ExportHarnessPreset, PipelineState } from '../types/pipeline';
import { hasSafeDownloadUrl } from '../utils/binaryFiles';
import {
  evaluateHarnessCompatibility,
  getHarnessPresetMeta,
  HARNESS_PRESETS,
} from '../utils/harnessPresets';
import {
  evaluateMcpExportCompatibility,
  type McpConfigTarget,
} from '../utils/mcpConfig';
import {
  buildExportManifest,
  collectReferencedDefinitions,
} from '../utils/workflowGenerator';
import { buildWorkflowCliCommands } from '../utils/workspaceCliCommands';
import {
  downloadPipelineZip,
  formatBytes,
} from '../utils/zipExporter';
import {
  copyText,
  downloadDiagramPng,
  downloadTextFile,
  generateDiagramSvg,
  generateMermaidFlowchart,
  slugifyDiagramName,
  DEFAULT_DIAGRAM_EXPORT_OPTIONS,
} from '../utils/diagramExporter';

interface ExportModalProps {
  state: PipelineState;
  workflowId: string;
  isPublished: boolean;
  harness: ExportHarnessPreset;
  onChangeHarness: (harness: ExportHarnessPreset) => void;
  onToggleInlineDefinitions: (inline: boolean) => void;
  onReviewDefinition: (definitionId: string) => void;
  onReviewMcpServer?: (serverId: string, preferredTab?: McpConfigTarget) => void;
  onClose: () => void;
}

export function ExportModal({
  state,
  workflowId,
  isPublished,
  harness,
  onChangeHarness,
  onToggleInlineDefinitions,
  onReviewDefinition,
  onReviewMcpServer,
  onClose,
}: ExportModalProps) {
  const [includeUnused, setIncludeUnused] = useState(false);
  const [includeJson, setIncludeJson] = useState(true);
  const [includeBothMcp, setIncludeBothMcp] = useState(true);
  const [selectedPath, setSelectedPath] = useState('WORKFLOW.md');
  const [mobilePane, setMobilePane] = useState<'files' | 'preview'>('files');
  const [downloadedName, setDownloadedName] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [compatExpanded, setCompatExpanded] = useState(false);
  const [mcpCompatUserToggled, setMcpCompatUserToggled] = useState<boolean | null>(null);
  const [copiedShell, setCopiedShell] = useState<'bash' | 'powershell' | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [diagramBusy, setDiagramBusy] = useState<'svg' | 'png' | 'mermaid' | null>(null);
  const [commandMenuOpen, setCommandMenuOpen] = useState(false);
  const commandButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isExporting) {
        event.preventDefault();
        if (commandMenuOpen) {
          setCommandMenuOpen(false);
          commandButtonRef.current?.focus();
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isExporting, commandMenuOpen, onClose]);

  const harnessMeta = getHarnessPresetMeta(harness);
  const mcpServersToExport = useMemo(() => {
    const all = state.mcpServers || [];
    if (includeUnused) return all;
    const assigned = new Set(state.workflow.mcpServerIds || []);
    return all.filter((s) => assigned.has(s.id));
  }, [state.mcpServers, state.workflow.mcpServerIds, includeUnused]);

  const hasExportableMcp = mcpServersToExport.length > 0;

  const mcpCompatibility = useMemo(
    () => evaluateMcpExportCompatibility(mcpServersToExport, harness, includeBothMcp),
    [mcpServersToExport, harness, includeBothMcp],
  );
  const showMcpCompatDetails =
    mcpCompatUserToggled !== null
      ? mcpCompatUserToggled
      : mcpCompatibility.unsupportedCount > 0;

  const manifest = useMemo(
    () =>
      buildExportManifest(state, {
        includeUnusedLibrary: includeUnused,
        includePipelineJson: includeJson,
        includeBothCopilotAndOpenCodeMcp: includeBothMcp,
        harness,
      }),
    [state, includeUnused, includeJson, includeBothMcp, harness],
  );

  const defsToCheck = useMemo(
    () =>
      includeUnused ? state.definitions : collectReferencedDefinitions(state),
    [state, includeUnused],
  );

  const compatibility = useMemo(
    () => evaluateHarnessCompatibility(defsToCheck, harness),
    [defsToCheck, harness],
  );

  const totalBytes = useMemo(
    () => manifest.reduce((sum, entry) => sum + entry.sizeBytes, 0),
    [manifest],
  );

  const activeEntry =
    manifest.find((entry) => entry.path === selectedPath) || manifest[0];

  const handleSelectHarness = (next: ExportHarnessPreset) => {
    onChangeHarness(next);
    setDownloadedName(null);
    setCopiedShell(null);
    setCopyError(null);
  };

  const handleDownloadZip = async () => {
    setIsExporting(true);
    setExportError(null);
    setCopyError(null);
    setCopiedShell(null);
    try {
      const filename = await downloadPipelineZip(
        state.workflow.title,
        manifest,
        harness,
      );
      setDownloadedName(filename);
    } catch (error) {
      setExportError(
        error instanceof Error
          ? error.message
          : 'Could not package the .zip archive.',
      );
    } finally {
      setIsExporting(false);
    }
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const cliCommands = buildWorkflowCliCommands(origin, workflowId, harness);
  const copyCommand = async (shell: 'bash' | 'powershell') => {
    try {
      await navigator.clipboard.writeText(cliCommands[shell]);
      setCopiedShell(shell);
      setCopyError(null);
      setExportError(null);
      setDownloadedName(null);
      setCommandMenuOpen(false);
      commandButtonRef.current?.focus();
    } catch {
      setCopiedShell(null);
      setCopyError('Could not copy the command. Check your clipboard permissions and try again.');
    }
  };

  const hasCompatIssues = compatibility.items.length > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-lg shadow-xl flex flex-col h-[92dvh] sm:h-auto sm:max-h-[90dvh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h2
              id="export-modal-title"
              data-tour="export-title"
              className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate"
            >
              Export Agent-Ready Pipeline Bundle
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
              {manifest.length} files · {formatBytes(totalBytes)} total ·{' '}
              {harnessMeta.label}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="inline-flex items-center justify-center w-9 h-9 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Target Harness Preset Selector */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 whitespace-nowrap">
              Target Harness
            </span>
            <div
              role="radiogroup"
              aria-label="Export target harness"
              className="grid grid-cols-2 sm:inline-grid sm:grid-cols-4 gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md"
            >
              {HARNESS_PRESETS.map((preset) => {
                const active = preset.id === harness;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    title={preset.description}
                    onClick={() => handleSelectHarness(preset.id)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                      active
                        ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {preset.shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-end">
            <code
              title={harnessMeta.description}
              className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate"
            >
              {harnessMeta.layoutHint}
            </code>
          </div>
        </div>

        {/* Harness Compatibility Status Strip */}
        {compatibility.checkedCount > 0 && (
          <div
            data-testid="harness-compatibility-strip"
            className={`px-4 sm:px-6 py-2 border-b border-slate-200 dark:border-slate-800 text-xs ${
              compatibility.errorCount > 0
                ? 'bg-red-50/70 dark:bg-red-950/30'
                : compatibility.warningCount > 0
                  ? 'bg-amber-50/70 dark:bg-amber-950/30'
                  : 'bg-emerald-50/50 dark:bg-emerald-950/20'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {compatibility.errorCount > 0 ? (
                  <AlertCircle
                    className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0"
                    aria-hidden="true"
                  />
                ) : compatibility.warningCount > 0 ? (
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="text-slate-800 dark:text-slate-200 truncate">
                  {!hasCompatIssues ? (
                    <>
                      <span className="font-mono tabular-nums font-semibold">
                        {compatibility.checkedCount}/{compatibility.checkedCount}
                      </span>{' '}
                      agents &amp; skills valid for {harnessMeta.shortLabel}.
                    </>
                  ) : (
                    <>
                      <span className="font-semibold">{harnessMeta.label} check:</span>{' '}
                      <span className="font-mono tabular-nums">
                        {compatibility.errorCount}{' '}
                        {compatibility.errorCount === 1 ? 'error' : 'errors'},{' '}
                        {compatibility.warningCount}{' '}
                        {compatibility.warningCount === 1 ? 'warning' : 'warnings'}
                      </span>{' '}
                      across {compatibility.items.length}{' '}
                      {compatibility.items.length === 1 ? 'definition' : 'definitions'}.
                    </>
                  )}
                </span>
              </div>

              {hasCompatIssues && (
                <button
                  type="button"
                  onClick={() => setCompatExpanded((prev) => !prev)}
                  aria-expanded={compatExpanded}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
                >
                  {compatExpanded ? 'Hide details' : 'View details'}
                  {compatExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              )}
            </div>

            {hasCompatIssues && compatExpanded && (
              <ul className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-1.5 max-h-32 overflow-y-auto">
                {compatibility.items.map((item) => (
                  <li
                    key={item.definitionId}
                    className="flex items-start justify-between gap-2 text-[11.5px]"
                  >
                    <div className="min-w-0">
                      <span
                        className={`font-semibold ${
                          item.severity === 'error'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {item.name}
                      </span>{' '}
                      <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                        ({item.kind})
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {' '}
                        — {item.summary}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onReviewDefinition(item.definitionId)}
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Review
                      <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* MCP Server Compatibility & Schema Warning Strip */}
        {mcpCompatibility.issues.length > 0 && (
          <div
            data-testid="mcp-export-compatibility-strip"
            className={`px-4 sm:px-6 py-2 border-b border-slate-200 dark:border-slate-800 text-xs ${
              mcpCompatibility.unsupportedCount > 0
                ? 'bg-red-50/70 dark:bg-red-950/30'
                : 'bg-amber-50/70 dark:bg-amber-950/30'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {mcpCompatibility.unsupportedCount > 0 ? (
                  <AlertCircle
                    className="w-3.5 h-3.5 text-red-600 dark:text-red-400 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                )}
                <span className="text-slate-800 dark:text-slate-200 truncate">
                  <span className="font-semibold">MCP check ({harnessMeta.shortLabel}):</span>{' '}
                  {mcpCompatibility.unsupportedCount > 0 ? (
                    <>
                      <span className="font-mono tabular-nums font-semibold text-red-700 dark:text-red-400">
                        {mcpCompatibility.unsupportedCount} unsupported
                      </span>
                      {mcpCompatibility.warningCount > 0 && (
                        <>
                          {' · '}
                          <span className="font-mono tabular-nums">
                            {mcpCompatibility.warningCount}{' '}
                            {mcpCompatibility.warningCount === 1 ? 'warning' : 'warnings'}
                          </span>
                        </>
                      )}{' '}
                      — missing config will be omitted from export.
                    </>
                  ) : (
                    <>
                      <span className="font-mono tabular-nums">
                        {mcpCompatibility.warningCount}
                      </span>{' '}
                      MCP {mcpCompatibility.warningCount === 1 ? 'server has' : 'servers have'}{' '}
                      schema or cross-harness warnings.
                    </>
                  )}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setMcpCompatUserToggled(!showMcpCompatDetails)}
                aria-expanded={showMcpCompatDetails}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0"
              >
                {showMcpCompatDetails ? 'Hide details' : 'View details'}
                {showMcpCompatDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                )}
              </button>
            </div>

            {showMcpCompatDetails && (
              <ul className="mt-2 pt-2 border-t border-slate-200/70 dark:border-slate-700/60 space-y-1.5 max-h-32 overflow-y-auto">
                {mcpCompatibility.issues.map((issue) => (
                  <li
                    key={issue.server.id}
                    className="flex items-start justify-between gap-2 text-[11.5px]"
                  >
                    <div className="min-w-0">
                      <span
                        className={`font-semibold ${
                          issue.severity === 'error'
                            ? 'text-red-700 dark:text-red-400'
                            : 'text-amber-700 dark:text-amber-400'
                        }`}
                      >
                        {issue.server.name}
                      </span>{' '}
                      <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                        ({issue.server.key})
                      </span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {' '}
                        — {issue.messages[0]}
                      </span>
                    </div>
                    {onReviewMcpServer && (
                      <button
                        type="button"
                        onClick={() =>
                          onReviewMcpServer(issue.server.id, issue.missingTargets[0])
                        }
                        className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                      >
                        Configure
                        <ArrowUpRight className="w-3 h-3" aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* Options bar */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-50 dark:bg-slate-800/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-700 dark:text-slate-300">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeUnused}
              onChange={(e) => setIncludeUnused(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
            />
            Include unused library files
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={includeJson}
              onChange={(e) => setIncludeJson(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
            />
            Include pipeline.json
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={state.workflow.inlineDefinitions}
              onChange={(e) => onToggleInlineDefinitions(e.target.checked)}
              className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
            />
            Inline definitions in WORKFLOW.md
          </label>
          {hasExportableMcp && (
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                data-testid="export-dual-mcp-checkbox"
                checked={includeBothMcp}
                onChange={(e) => setIncludeBothMcp(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-600 text-blue-700 focus:ring-blue-600"
              />
              Export MCP for both OpenCode &amp; Copilot
            </label>
          )}
        </div>

        {/* Mobile pane switcher (< md) */}
        <div className="md:hidden px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
          <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-md">
            <button
              type="button"
              onClick={() => setMobilePane('files')}
              className={`py-1.5 text-xs font-medium rounded transition-colors ${
                mobilePane === 'files'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Files ({manifest.length})
            </button>
            <button
              type="button"
              onClick={() => setMobilePane('preview')}
              className={`py-1.5 text-xs font-medium rounded transition-colors truncate px-2 ${
                mobilePane === 'preview'
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Preview
            </button>
          </div>
        </div>

        {/* Split Manifest + File Preview */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 md:divide-x divide-slate-200 dark:divide-slate-800 overflow-hidden">
          {/* File list */}
          <div
            className={`${
              mobilePane === 'files' ? 'block' : 'hidden'
            } md:block md:col-span-5 overflow-y-auto p-3 space-y-1`}
          >
            <div className="px-2 py-1 text-[11px] font-medium text-slate-400 dark:text-slate-500 flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
              Archive Contents ({harnessMeta.shortLabel})
            </div>
            {manifest.map((entry) => {
              const active = activeEntry?.path === entry.path;
              const isMcpConfig =
                entry.path === 'opencode.json' ||
                entry.path === '.vscode/mcp.json' ||
                entry.path === '.mcp.json';
              return (
                <button
                  key={entry.path}
                  type="button"
                  data-testid={`export-file-${entry.path}`}
                  onClick={() => {
                    setSelectedPath(entry.path);
                    setMobilePane('preview');
                  }}
                  className={`w-full px-2.5 py-2.5 md:py-2 rounded-md text-left flex items-center justify-between gap-2 transition-colors ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 font-medium'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    {entry.isBinary || entry.category === 'asset' ? (
                      <Paperclip
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                        aria-hidden="true"
                      />
                    ) : isMcpConfig ? (
                      <Server
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-blue-600/80 dark:text-blue-400/80'
                        }`}
                        aria-hidden="true"
                      />
                    ) : (
                      <FileText
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                        aria-hidden="true"
                      />
                    )}
                    <span className="font-mono text-xs truncate">
                      {entry.path}
                    </span>
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0">
                    {formatBytes(entry.sizeBytes)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* File Content Preview */}
          <div
            className={`${
              mobilePane === 'preview' ? 'flex' : 'hidden'
            } md:flex md:col-span-7 flex-col min-h-0 bg-slate-50/50 dark:bg-slate-950/70`}
          >
            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between">
              <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 truncate">
                {activeEntry?.path}
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-400 dark:text-slate-500 shrink-0 ml-2">
                {activeEntry ? formatBytes(activeEntry.sizeBytes) : ''}
              </span>
            </div>
            {activeEntry?.isBinary ? (
              <div
                data-testid="export-binary-preview"
                className="flex-1 overflow-auto p-6 flex flex-col items-start gap-4 text-xs text-slate-700 dark:text-slate-300"
              >
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Paperclip className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                  <span>Binary / Attached Asset</span>
                </div>
                <dl className="grid grid-cols-[110px_1fr] gap-y-2 gap-x-3 w-full text-xs">
                  <dt className="text-slate-500 dark:text-slate-400">Archive Path</dt>
                  <dd className="font-mono text-slate-900 dark:text-slate-100 break-all">
                    {activeEntry.path}
                  </dd>
                  <dt className="text-slate-500 dark:text-slate-400">MIME Type</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">
                    {activeEntry.mimeType || 'application/octet-stream'}
                  </dd>
                  <dt className="text-slate-500 dark:text-slate-400">File Size</dt>
                  <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                    {formatBytes(activeEntry.sizeBytes)}
                  </dd>
                  <dt className="text-slate-500 dark:text-slate-400">Agent Notes</dt>
                  <dd className="text-slate-700 dark:text-slate-300 leading-relaxed">
                    {activeEntry.description ||
                      'No description provided. Agents will still see this file path, type, and size in WORKFLOW.md.'}
                  </dd>
                </dl>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  The raw file bytes are fetched automatically and packed at{' '}
                  <code className="font-mono">{activeEntry.path}</code> when you download the{' '}
                  <code className="font-mono">.zip</code> archive.
                </p>
                {hasSafeDownloadUrl(activeEntry.downloadUrl) && (
                  <a
                    href={activeEntry.downloadUrl}
                    download={activeEntry.path.split('/').pop()}
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-100 dark:hover:bg-blue-950 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    Download File Directly
                  </a>
                )}
              </div>
            ) : (
              <pre className="flex-1 overflow-auto p-4 font-mono text-[11.5px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words select-text">
                {activeEntry?.content}
              </pre>
            )}
          </div>
        </div>

        <div className="px-4 sm:px-6 py-2.5 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-200">Pipeline Diagram</div>
          <div className="flex items-center gap-1.5">
            {([
              ['svg', 'SVG'],
              ['png', 'PNG (2×)'],
              ['mermaid', 'Copy Mermaid'],
            ] as const).map(([kind, label]) => (
              <button
                key={kind}
                type="button"
                disabled={diagramBusy !== null || state.stations.length === 0}
                onClick={async () => {
                  setDiagramBusy(kind);
                  try {
                    const isDark = document.documentElement.classList.contains('dark');
                    const stem = slugifyDiagramName(state.workflow.title.trim() || 'Untitled AI Pipeline');
                    if (kind === 'mermaid') {
                      await copyText(generateMermaidFlowchart(state, 'LR'));
                      setExportError(null);
                    } else {
                      const svg = generateDiagramSvg(state, DEFAULT_DIAGRAM_EXPORT_OPTIONS, isDark);
                      if (kind === 'png') {
                        await downloadDiagramPng(svg, `${stem}.png`);
                      } else {
                        downloadTextFile(`${stem}.svg`, svg, 'image/svg+xml;charset=utf-8');
                      }
                    }
                  } catch (error) {
                    setExportError(error instanceof Error ? error.message : 'Could not export the diagram');
                  } finally {
                    setDiagramBusy(null);
                  }
                }}
                className="h-8 px-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {diagramBusy === kind ? 'Working…' : label}
              </button>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div data-testid="export-footer" className="px-4 sm:px-6 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-400 min-w-0">
            {copyError || exportError ? (
              <span
                role="alert"
                className="inline-flex items-start gap-1.5 text-red-700 dark:text-red-400 font-medium"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{copyError || exportError}</span>
              </span>
            ) : copiedShell ? (
              <span role="status" className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Copied {copiedShell === 'bash' ? 'Bash' : 'PowerShell'} command
              </span>
            ) : downloadedName ? (
              <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                Downloaded {downloadedName}
              </span>
            ) : (
              <span>
                Extract into your repository root for{' '}
                <strong className="font-medium text-slate-800 dark:text-slate-200">
                  {harnessMeta.label}
                </strong>{' '}
                and start from{' '}
                <code className="font-mono text-[11px] text-slate-800 dark:text-slate-200">
                  WORKFLOW.md
                </code>
                .
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <div
              className="relative flex-1 sm:flex-none"
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setCommandMenuOpen(false);
              }}
            >
              <button
                ref={commandButtonRef}
                type="button"
                aria-expanded={commandMenuOpen}
                aria-controls="export-command-menu"
                onClick={() => setCommandMenuOpen((open) => !open)}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
              >
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                Copy command
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <div
                id="export-command-menu"
                hidden={!commandMenuOpen}
                className="absolute bottom-full right-0 mb-1 w-56 z-10 rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-1 shadow-lg"
              >
                {!isPublished && (
                  <p className="px-2.5 py-2 text-xs text-slate-500 dark:text-slate-400">
                    Publish this workflow to enable terminal downloads.
                  </p>
                )}
                {(['powershell', 'bash'] as const).map((shell) => (
                  <button
                    key={shell}
                    type="button"
                    disabled={!isPublished}
                    onClick={() => void copyCommand(shell)}
                    className="w-full px-2.5 py-2 text-left text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 disabled:cursor-not-allowed rounded"
                  >
                    Copy {shell === 'bash' ? 'Bash' : 'PowerShell'} command
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              disabled={isExporting}
              onClick={handleDownloadZip}
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 disabled:opacity-60 rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              {isExporting ? 'Packaging...' : 'Download (.zip)'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
