import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CloudUpload,
  Copy,
  Download,
  Eye,
  FileText,
  FolderOpen,
  Globe,
  HardDrive,
  Lock,
  Pencil,
  Plus,
  PlusSquare,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PIPELINE_PRESETS, type PipelinePreset } from '../data/starterLibrary';
import type {
  ExportHarnessPreset,
  PipelineState,
  WorkflowHarness,
} from '../types/pipeline';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';
import { getHarnessPresetMeta, HARNESS_PRESETS } from '../utils/harnessPresets';
import { slugify } from '../utils/markdownParser';
import {
  buildMultiWorkflowExportManifest,
  resolveRecommendedExportHarness,
} from '../utils/multiWorkflowExporter';
import {
  upsertActiveWorkflowState,
  type SavedWorkflowRecord,
  type WorkspaceCollection,
} from '../utils/workspaceStore';
import { downloadMultiWorkflowZip, formatBytes } from '../utils/zipExporter';

interface WorkflowsViewProps {
  workspace: WorkspaceCollection;
  activeState: PipelineState;
  activeHarness: WorkflowHarness;
  canContribute?: boolean;
  canEditWorkflow?: (workflowId: string) => boolean;
  canDeleteWorkflow?: (workflowId: string) => boolean;
  isWorkflowPublished?: (workflowId: string) => boolean;
  onPublishWorkflow?: (workflowId?: string) => Promise<void>;
  onRequestSignIn?: () => void;
  onSwitchWorkflow: (workflowId: string) => void;
  onRenameWorkflow: (workflowId: string, title: string, slug: string) => void;
  onDuplicateWorkflow: (workflowId: string) => void;
  onDeleteWorkflow: (workflowId: string) => void;
  onLoadPreset: (preset: PipelinePreset, targetHarness: WorkflowHarness) => void;
  onOpenNewWorkflow: (options?: {
    initialPresetId?: string | 'blank';
    initialHarness?: WorkflowHarness;
    initialSourceWorkflowId?: string;
  }) => void;
  onOpenImport: () => void;
  onNotify: (message: string) => void;
}

export function WorkflowsView({
  workspace,
  activeState,
  activeHarness,
  canContribute = true,
  canEditWorkflow,
  canDeleteWorkflow,
  isWorkflowPublished,
  onPublishWorkflow,
  onRequestSignIn,
  onSwitchWorkflow,
  onRenameWorkflow,
  onDuplicateWorkflow,
  onDeleteWorkflow,
  onLoadPreset,
  onOpenNewWorkflow,
  onOpenImport,
  onNotify,
}: WorkflowsViewProps) {
  // Always evaluate against the latest live active workflow state
  const syncedWorkflows: SavedWorkflowRecord[] = useMemo(
    () => upsertActiveWorkflowState(workspace, activeState).workflows,
    [workspace, activeState],
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    syncedWorkflows.map((w) => w.id),
  );
  const [templateHarness, setTemplateHarness] = useState<WorkflowHarness>(activeHarness);
  const [customExportHarness, setCustomExportHarness] =
    useState<ExportHarnessPreset | null>(null);
  const [includePipelineJson, setIncludePipelineJson] = useState(true);
  const [includeBothMcp, setIncludeBothMcp] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);

  // Merged bundle preview dialog state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPath, setPreviewPath] = useState<string>('WORKFLOW.md');

  // Inline rename / Workflow ID editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSlug, setEditSlug] = useState('');

  // Keep selection clean when workflows are deleted or newly added
  const validSelectedIds = useMemo(() => {
    const existingSet = new Set(syncedWorkflows.map((w) => w.id));
    return selectedIds.filter((id) => existingSet.has(id));
  }, [syncedWorkflows, selectedIds]);

  const selectedRecords = useMemo(() => {
    const selectedSet = new Set(validSelectedIds);
    return syncedWorkflows.filter((w) => selectedSet.has(w.id));
  }, [syncedWorkflows, validSelectedIds]);

  const effectiveExportHarness: ExportHarnessPreset = useMemo(() => {
    if (customExportHarness) return customExportHarness;
    return resolveRecommendedExportHarness(
      selectedRecords.length > 0 ? selectedRecords : syncedWorkflows,
    );
  }, [customExportHarness, selectedRecords, syncedWorkflows]);

  const mergedResult = useMemo(
    () =>
      buildMultiWorkflowExportManifest(selectedRecords, {
        harness: effectiveExportHarness,
        includePipelineJson,
        includeBothCopilotAndOpenCodeMcp: includeBothMcp,
      }),
    [selectedRecords, effectiveExportHarness, includePipelineJson, includeBothMcp],
  );

  const allSelected =
    syncedWorkflows.length > 0 && validSelectedIds.length === syncedWorkflows.length;

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(syncedWorkflows.map((w) => w.id));
    }
  };

  const toggleSelectOne = (workflowId: string) => {
    setSelectedIds((prev) =>
      prev.includes(workflowId)
        ? prev.filter((id) => id !== workflowId)
        : [...prev, workflowId],
    );
  };

  const beginEditIdentity = (rec: SavedWorkflowRecord) => {
    setEditingId(rec.id);
    setEditTitle(rec.state.workflow.title || '');
    setEditSlug(slugify(rec.state.workflow.slug || rec.state.workflow.title || rec.id));
  };

  const saveEditIdentity = (workflowId: string) => {
    onRenameWorkflow(workflowId, editTitle, editSlug);
    setEditingId(null);
  };

  const handleDownloadMerged = async () => {
    if (selectedRecords.length === 0 || mergedResult.entries.length === 0) return;
    setIsDownloading(true);
    try {
      const filename = await downloadMultiWorkflowZip(
        selectedRecords.length,
        mergedResult.entries,
        effectiveExportHarness,
        mergedResult.workflows[0]?.workflowId,
      );
      onNotify(
        selectedRecords.length === 1
          ? `Downloaded ${filename}`
          : `Downloaded merged bundle ${filename} (${selectedRecords.length} workflows, ${mergedResult.summary.totalFiles} files)`,
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleOpenPreview = () => {
    if (mergedResult.entries.length === 0) return;
    setPreviewPath(mergedResult.entries[0].path);
    setPreviewOpen(true);
  };

  const activePreviewEntry =
    mergedResult.entries.find((e) => e.path === previewPath) || mergedResult.entries[0];
  const harnessMeta = getHarnessPresetMeta(effectiveExportHarness);

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Page Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex-1 min-w-[260px]">
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
              Workflows
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
              Manage workflow names and IDs, start from a template or previous workflow, or merge and download multiple workflows into one bundle.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenImport}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              Import...
            </button>
            <button
              type="button"
              data-testid="workflows-new-button"
              onClick={() =>
                onOpenNewWorkflow({
                  initialPresetId: 'blank',
                  initialHarness: templateHarness,
                })
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              New Workflow
            </button>
          </div>
        </div>

        {/* Section 1: Current Draft & Shared Workflows + Multi-Workflow Merged Download */}
        <section aria-labelledby="saved-workflows-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="saved-workflows-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Current Draft &amp; Shared Workflows ({syncedWorkflows.length})
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Your local workspace holds the active workflow; sign in to publish workflows to the shared database.
            </span>
          </div>

          {!canContribute && (
            <div
              data-testid="workflows-public-readonly-banner"
              className="px-4 py-2.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2 min-w-0">
                <Lock className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                <span>
                  Anyone can open, edit locally, or merge-download shared workflows. Sign in with Google to save workflows to the shared database.
                </span>
              </div>
              {onRequestSignIn && (
                <button
                  type="button"
                  onClick={onRequestSignIn}
                  className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  Sign in with Google
                </button>
              )}
            </div>
          )}

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
            {/* Multi-select & Merged Download Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all workflows for merged download"
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600"
                  />
                  <span className="font-mono tabular-nums">
                    {validSelectedIds.length} of {syncedWorkflows.length} selected
                  </span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="multi-export-harness" className="sr-only">
                  Merged download target harness layout
                </label>
                <select
                  id="multi-export-harness"
                  data-testid="multi-export-harness-select"
                  value={effectiveExportHarness}
                  onChange={(e) =>
                    setCustomExportHarness(e.target.value as ExportHarnessPreset)
                  }
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                >
                  {HARNESS_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      Layout: {preset.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  data-testid="preview-merged-workflows-btn"
                  disabled={selectedRecords.length === 0}
                  onClick={handleOpenPreview}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  Preview Merged
                </button>

                <button
                  type="button"
                  data-testid="download-merged-workflows-btn"
                  disabled={selectedRecords.length === 0 || isDownloading}
                  onClick={handleDownloadMerged}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  {selectedRecords.length <= 1
                    ? 'Download Selected (.zip)'
                    : `Download Merged (${selectedRecords.length}) .zip`}
                </button>
              </div>
            </div>

            {/* Live Merged Summary Strip */}
            {selectedRecords.length > 0 && (
              <div
                data-testid="merged-bundle-summary"
                className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-2 text-[11.5px]"
              >
                <div className="text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  Merged bundle:{' '}
                  <span className="text-slate-900 dark:text-slate-100 font-medium">
                    {mergedResult.summary.workflowCount}{' '}
                    {mergedResult.summary.workflowCount === 1 ? 'workflow' : 'workflows'}
                  </span>
                  {' · '}
                  {mergedResult.summary.stationCount} stations
                  {' · '}
                  {mergedResult.summary.agentCount} agents
                  {' · '}
                  {mergedResult.summary.skillCount} skills
                  {mergedResult.summary.mcpServerCount > 0
                    ? ` · ${mergedResult.summary.mcpServerCount} MCP`
                    : ''}
                  {' · '}
                  {mergedResult.summary.totalFiles} files (
                  {formatBytes(mergedResult.summary.totalBytes)})
                </div>

                {mergedResult.harnessMismatches.length > 0 && (
                  <div className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {mergedResult.harnessMismatches.length} selected{' '}
                      {mergedResult.harnessMismatches.length === 1 ? 'workflow targets' : 'workflows target'}{' '}
                      a different harness than {harnessMeta.shortLabel}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Saved Workflow Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {syncedWorkflows.map((rec) => {
                const isActive = rec.id === workspace.activeWorkflowId;
                const isSelected = validSelectedIds.includes(rec.id);
                const isEditing = editingId === rec.id;
                const wfSlug = slugify(rec.state.workflow.slug || rec.state.workflow.title || rec.id);
                const wfHarness = rec.state.workflow.targetHarness || 'opencode';
                const mcpCount = (rec.state.workflow.mcpServerIds || []).length;
                const published = isWorkflowPublished ? isWorkflowPublished(rec.id) : false;
                const canRenameThis = isActive || !canEditWorkflow || canEditWorkflow(rec.id);
                const canDeleteThis = published
                  ? canDeleteWorkflow
                    ? canDeleteWorkflow(rec.id)
                    : false
                  : false;

                return (
                  <div
                    key={rec.id}
                    data-testid={`workflow-row-${wfSlug}`}
                    className={`px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                      isSelected
                        ? 'bg-blue-50/25 dark:bg-blue-950/15'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(rec.id)}
                        aria-label={`Select workflow ${rec.state.workflow.title}`}
                        className="mt-1 rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 shrink-0"
                      />

                      {isEditing ? (
                        <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-xl">
                          <div>
                            <label
                              htmlFor={`edit-wf-title-${rec.id}`}
                              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
                            >
                              Workflow Name
                            </label>
                            <input
                              id={`edit-wf-title-${rec.id}`}
                              type="text"
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="w-full px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                            />
                          </div>
                          <div>
                            <label
                              htmlFor={`edit-wf-slug-${rec.id}`}
                              className="block text-[11px] font-medium text-slate-600 dark:text-slate-400 mb-0.5"
                            >
                              Workflow ID
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                id={`edit-wf-slug-${rec.id}`}
                                type="text"
                                value={editSlug}
                                onChange={(e) => setEditSlug(e.target.value)}
                                className="flex-1 min-w-0 px-2.5 py-1.5 font-mono text-xs bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded text-slate-900 dark:text-slate-100 focus:outline-none focus:border-blue-600"
                              />
                              <button
                                type="button"
                                onClick={() => saveEditIdentity(rec.id)}
                                aria-label="Save workflow name and ID"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 rounded transition-colors whitespace-nowrap"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingId(null)}
                                aria-label="Cancel workflow edit"
                                className="p-1.5 text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 rounded"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {rec.state.workflow.title || 'Untitled AI Pipeline'}
                            </span>
                            <code
                              data-testid={`workflow-id-${wfSlug}`}
                              className="font-mono text-[11.5px] text-slate-500 dark:text-slate-400"
                            >
                              {wfSlug}
                            </code>
                            {isActive && (
                              <span className="text-xs font-medium text-blue-700 dark:text-blue-400">
                                · Active
                              </span>
                            )}
                            <span
                              data-testid={`workflow-scope-${wfSlug}`}
                              className={`inline-flex items-center gap-1 text-[11px] font-medium ${
                                published
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {published ? (
                                <>
                                  <Globe className="w-3 h-3" aria-hidden="true" />
                                  Shared DB
                                </>
                              ) : (
                                <>
                                  <HardDrive className="w-3 h-3" aria-hidden="true" />
                                  Local draft
                                </>
                              )}
                            </span>
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                            <span>{getWorkflowHarnessLabel(wfHarness)}</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.state.stations.length} stations</span>
                            <span aria-hidden="true">·</span>
                            <span>{rec.state.edges.length} edges</span>
                            {mcpCount > 0 && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{mcpCount} MCP</span>
                              </>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-7 md:pl-0 shrink-0">
                        <button
                          type="button"
                          onClick={() => onSwitchWorkflow(rec.id)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                        >
                          {isActive ? 'Open Editor' : 'Open'}
                        </button>
                        {isActive && onPublishWorkflow && (
                          <button
                            type="button"
                            data-testid={`workflow-publish-${wfSlug}`}
                            onClick={() => {
                              if (!canContribute) {
                                onRequestSignIn?.();
                              } else {
                                void onPublishWorkflow(rec.id);
                              }
                            }}
                            title={
                              !canContribute
                                ? 'Sign in with Google to save this workflow to the shared database'
                                : published && canEditWorkflow && canEditWorkflow(rec.id)
                                  ? 'Update published workflow in shared database'
                                  : 'Save workflow to shared database'
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                              canContribute
                                ? 'text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/50 border-blue-200 dark:border-blue-800 hover:bg-blue-100/70 dark:hover:bg-blue-950'
                                : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                            }`}
                          >
                            {canContribute ? (
                              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Lock className="w-3 h-3" aria-hidden="true" />
                            )}
                            {!canContribute
                              ? 'Sign in to Save'
                              : published && canEditWorkflow && canEditWorkflow(rec.id)
                                ? 'Update in DB'
                                : 'Save to DB'}
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`workflow-use-as-base-${wfSlug}`}
                          onClick={() =>
                            onOpenNewWorkflow({
                              initialSourceWorkflowId: rec.id,
                              initialHarness: wfHarness,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                          New from This
                        </button>
                        {canRenameThis && (
                          <button
                            type="button"
                            onClick={() => beginEditIdentity(rec)}
                            aria-label={`Edit name and ID for ${rec.state.workflow.title}`}
                            title="Edit name & workflow ID"
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDuplicateWorkflow(rec.id)}
                          aria-label={`Duplicate ${rec.state.workflow.title}`}
                          title="Load copy into local workspace"
                          className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                        {canDeleteThis && (
                          <button
                            type="button"
                            onClick={() => onDeleteWorkflow(rec.id)}
                            aria-label={`Delete ${rec.state.workflow.title}`}
                            title="Delete published workflow from shared database"
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 2: Create New Workflow from Template or Blank */}
        <section aria-labelledby="workflow-templates-heading" className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2
                id="workflow-templates-heading"
                className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Create from Template
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Start a new workflow pre-wired with {getWorkflowHarnessLabel(templateHarness)}-conforming agents and skills.
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Template target harness"
              className="inline-flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-md shrink-0 self-start sm:self-center"
            >
              {(['opencode', 'github-claude'] as const).map((harness) => {
                const active = templateHarness === harness;
                return (
                  <button
                    key={harness}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setTemplateHarness(harness)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-slate-100 shadow-xs'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    <Terminal className="w-3 h-3" aria-hidden="true" />
                    {getWorkflowHarnessLabel(harness)}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {PIPELINE_PRESETS.map((preset) => {
              const sample = preset.build(templateHarness);
              return (
                <div
                  key={preset.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {getWorkflowHarnessLabel(templateHarness)} · {sample.stations.length} stations ·{' '}
                      {sample.edges.length} edges
                    </div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {preset.name}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {preset.description}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500 truncate">
                      {sample.stations.map((s) => s.label).join(' → ')}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onOpenNewWorkflow({
                            initialPresetId: preset.id,
                            initialHarness: templateHarness,
                          })
                        }
                        className="px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                      >
                        New Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => onLoadPreset(preset, templateHarness)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
                      >
                        Load into Editor
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Start Blank Workflow
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Create an empty workflow with a custom name and ID while keeping your shared markdown library intact.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenNewWorkflow({
                    initialPresetId: 'blank',
                    initialHarness: templateHarness,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
                Blank Canvas
              </button>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-5 flex items-center justify-between gap-4">
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Import Bundle, Folder, or JSON
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Import an exported <code className="font-mono text-[11px]">.zip</code>, existing <code className="font-mono text-[11px]">.opencode</code>/<code className="font-mono text-[11px]">.claude</code>/<code className="font-mono text-[11px]">.github</code> folder, <code className="font-mono text-[11px]">WORKFLOW.md</code>, or workspace backup.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenImport}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                Import...
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Merged Multi-Workflow Bundle Preview Modal */}
      {previewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="merged-export-preview-title"
          data-testid="merged-export-preview-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setPreviewOpen(false)}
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
                  Merged Workflow Bundle Preview ({mergedResult.summary.workflowCount}{' '}
                  {mergedResult.summary.workflowCount === 1 ? 'Workflow' : 'Workflows'})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  {mergedResult.summary.totalFiles} files ·{' '}
                  {formatBytes(mergedResult.summary.totalBytes)} · {harnessMeta.label}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close merged bundle preview"
                className="p-1.5 text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 rounded"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Export Options Strip */}
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3 shrink-0 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includePipelineJson}
                    onChange={(e) => setIncludePipelineJson(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  Include {selectedRecords.length > 1 ? 'pipelines.json' : 'pipeline.json'}
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBothMcp}
                    onChange={(e) => setIncludeBothMcp(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  Include both OpenCode &amp; Copilot MCP configs
                </label>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {harnessMeta.layoutHint}
              </span>
            </div>

            {/* File Tree & Content Viewer */}
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)] overflow-hidden">
              <div
                data-testid="merged-export-file-list"
                className="border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 overflow-y-auto bg-slate-50/50 dark:bg-slate-950/30 p-2 space-y-0.5 max-h-44 md:max-h-none"
              >
                {mergedResult.entries.map((entry) => {
                  const selected = entry.path === activePreviewEntry?.path;
                  return (
                    <button
                      key={entry.path}
                      type="button"
                      onClick={() => setPreviewPath(entry.path)}
                      className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono flex items-center justify-between gap-2 transition-colors ${
                        selected
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 font-medium'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0 truncate">
                        {entry.path.includes('/') ? (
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
                    <pre
                      data-testid="merged-export-file-content"
                      className="flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words"
                    >
                      {activePreviewEntry.content}
                    </pre>
                  </>
                )}
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center justify-end gap-2 shrink-0 rounded-b-lg">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md"
              >
                Close
              </button>
              <button
                type="button"
                data-testid="merged-preview-download-btn"
                disabled={isDownloading}
                onClick={handleDownloadMerged}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                Download Merged .zip
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
