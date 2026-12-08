import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronDown,
  CloudUpload,
  Copy,
  Download,
  Eye,
  FileText,
  FolderOpen,
  FolderPlus,
  Globe,
  HardDrive,
  Layers,
  Link2,
  Lock,
  Paperclip,
  Pencil,
  Plus,
  PlusSquare,
  Search,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PIPELINE_PRESETS, type PipelinePreset } from '../data/starterLibrary';
import { hasSafeDownloadUrl } from '../utils/binaryFiles';
import type { CloudSyncStatus } from '../hooks/useCloudWorkspaceSync';
import type {
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  PipelineState,
  WorkflowCollection,
  WorkflowHarness,
  WorkflowNetworkPolicy,
} from '../types/pipeline';
import {
  buildCollectionShareUrl,
  findCollectionByLinkParam,
} from '../utils/collectionLink';
import { getWorkflowHarnessLabel } from '../utils/frontmatterValidator';
import { getHarnessPresetMeta, HARNESS_PRESETS } from '../utils/harnessPresets';
import { slugify } from '../utils/markdownParser';
import { applySharedNetworkPolicy } from '../utils/networkPolicy';
import {
  buildMultiWorkflowExportManifest,
  resolveRecommendedExportHarness,
} from '../utils/multiWorkflowExporter';
import {
  upsertActiveWorkflowState,
  type SavedWorkflowRecord,
  type WorkspaceCollection,
} from '../utils/workspaceStore';
import {
  buildWorkflowCollectionMembershipMap,
  computeBulkSelectUpdate,
  filterAndSortWorkflows,
  type WorkflowCollectionFilter,
  type WorkflowHarnessFilter,
  type WorkflowScopeFilter,
  type WorkflowSortOption,
} from '../utils/workflowCollectionFilters';
import { downloadMultiWorkflowZip, formatBytes } from '../utils/zipExporter';
import { AddToCollectionPopover } from './AddToCollectionPopover';
import {
  WorkflowCollectionModal,
  type WorkflowCollectionInput,
} from './WorkflowCollectionModal';

interface WorkflowsViewProps {
  workspace: WorkspaceCollection;
  activeState: PipelineState;
  activeHarness: WorkflowHarness;
  sharedNetworkPolicy: WorkflowNetworkPolicy;
  workflowCollections?: WorkflowCollection[];
  cloudSyncStatus?: CloudSyncStatus;
  pendingCollectionParam?: string | null;
  onClearCollectionParam?: () => void;
  canContribute?: boolean;
  canEditWorkflow?: (workflowId: string) => boolean;
  canDeleteWorkflow?: (workflowId: string) => boolean;
  canEditCollection?: (collectionId: string) => boolean;
  canDeleteCollection?: (collectionId: string) => boolean;
  isWorkflowPublished?: (workflowId: string) => boolean;
  onPublishWorkflow?: (workflowId?: string) => Promise<void>;
  onSaveWorkflowCollection?: (input: WorkflowCollectionInput) => Promise<boolean>;
  onAssignWorkflowsToCollection?: (
    collectionId: string,
    workflowIds: string[],
    mode: 'toggle' | 'add',
  ) => Promise<boolean>;
  onDeleteWorkflowCollection?: (collectionId: string) => Promise<void>;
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

type PreviewTarget =
  | { kind: 'selection' }
  | { kind: 'collection'; collectionId: string };

type CollectionModalState =
  | { open: false }
  | {
      open: true;
      collection: WorkflowCollection | null;
      duplicateFrom?: WorkflowCollection | null;
      initialWorkflowIds?: string[];
    };

export function WorkflowsView({
  workspace,
  activeState,
  activeHarness,
  sharedNetworkPolicy,
  workflowCollections = [],
  cloudSyncStatus = 'ready',
  pendingCollectionParam = null,
  onClearCollectionParam,
  canContribute = true,
  canEditWorkflow,
  canDeleteWorkflow,
  canEditCollection,
  canDeleteCollection,
  isWorkflowPublished,
  onPublishWorkflow,
  onSaveWorkflowCollection,
  onAssignWorkflowsToCollection,
  onDeleteWorkflowCollection,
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
    () => upsertActiveWorkflowState(workspace, activeState).workflows.map((record) => ({
      ...record,
      state: applySharedNetworkPolicy(record.state, sharedNetworkPolicy),
    })),
    [workspace, activeState, sharedNetworkPolicy],
  );

  const workflowById = useMemo(
    () => new Map(syncedWorkflows.map((w) => [w.id, w])),
    [syncedWorkflows],
  );

  const availableSkills: MarkdownDefinition[] = useMemo(
    () => activeState.definitions.filter((d) => d.kind === 'skill'),
    [activeState.definitions],
  );
  const availableMcpServers: McpServerConfig[] = useMemo(
    () => activeState.mcpServers || [],
    [activeState.mcpServers],
  );
  const definitionById = useMemo(
    () => new Map(activeState.definitions.map((d) => [d.id, d])),
    [activeState.definitions],
  );
  const mcpServerById = useMemo(
    () => new Map(availableMcpServers.map((s) => [s.id, s])),
    [availableMcpServers],
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    syncedWorkflows.map((w) => w.id),
  );
  const [templateHarness, setTemplateHarness] = useState<WorkflowHarness>(activeHarness);
  const [customExportHarness, setCustomExportHarness] =
    useState<ExportHarnessPreset | null>(null);
  const [includePipelineJson, setIncludePipelineJson] = useState(true);
  const [includeBothMcp, setIncludeBothMcp] = useState(true);
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  // Per-collection ephemeral download-time harness overrides
  const [collectionHarnessOverrides, setCollectionHarnessOverrides] = useState<
    Record<string, ExportHarnessPreset>
  >({});

  // Share-link copy confirmation & inline delete confirmation
  const [copiedCollectionId, setCopiedCollectionId] = useState<string | null>(null);
  const [confirmDeleteCollectionId, setConfirmDeleteCollectionId] = useState<string | null>(
    null,
  );
  const [confirmDeleteWorkflowId, setConfirmDeleteWorkflowId] = useState<string | null>(
    null,
  );
  const [deletingCollectionId, setDeletingCollectionId] = useState<string | null>(null);
  const [highlightedCollectionId, setHighlightedCollectionId] = useState<string | null>(null);

  // Merged bundle preview dialog state (for manual selection OR a saved collection)
  const [previewTarget, setPreviewTarget] = useState<PreviewTarget | null>(null);
  const [previewPath, setPreviewPath] = useState<string>('WORKFLOW.md');

  // Create/Edit/Duplicate collection modal state
  const [collectionModal, setCollectionModal] = useState<CollectionModalState>({
    open: false,
  });

  // Workflows list search, filters, sort & Add-to-Collection popovers
  const [workflowQuery, setWorkflowQuery] = useState('');
  const [workflowScopeFilter, setWorkflowScopeFilter] =
    useState<Exclude<WorkflowScopeFilter, 'selected'>>('all');
  const [workflowHarnessFilter, setWorkflowHarnessFilter] =
    useState<WorkflowHarnessFilter>('all');
  const [workflowCollectionFilter, setWorkflowCollectionFilter] =
    useState<WorkflowCollectionFilter>('all');
  const [workflowSort, setWorkflowSort] =
    useState<Exclude<WorkflowSortOption, 'selected-first'>>('updated-desc');
  const [bulkCollectionPopoverOpen, setBulkCollectionPopoverOpen] = useState(false);
  const [rowCollectionPopoverId, setRowCollectionPopoverId] = useState<string | null>(null);

  // Inline rename / Workflow ID editor state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSlug, setEditSlug] = useState('');

  const membershipMap = useMemo(
    () => buildWorkflowCollectionMembershipMap(workflowCollections),
    [workflowCollections],
  );

  // Reset collection filter if the filtered collection is deleted
  useEffect(() => {
    if (
      workflowCollectionFilter !== 'all' &&
      workflowCollectionFilter !== 'none' &&
      !workflowCollections.some((c) => c.id === workflowCollectionFilter)
    ) {
      setWorkflowCollectionFilter('all');
    }
  }, [workflowCollectionFilter, workflowCollections]);

  const filteredWorkflows = useMemo(
    () =>
      filterAndSortWorkflows(syncedWorkflows, {
        query: workflowQuery,
        harness: workflowHarnessFilter,
        scope: workflowScopeFilter,
        collectionFilter: workflowCollectionFilter,
        sortBy: workflowSort,
        membershipMap,
        isWorkflowPublished,
        isWorkflowOwnedByUser: canDeleteWorkflow,
      }),
    [
      syncedWorkflows,
      workflowQuery,
      workflowHarnessFilter,
      workflowScopeFilter,
      workflowCollectionFilter,
      workflowSort,
      membershipMap,
      isWorkflowPublished,
      canDeleteWorkflow,
    ],
  );

  const hasActiveWorkflowFilter =
    workflowQuery.trim().length > 0 ||
    workflowScopeFilter !== 'all' ||
    workflowHarnessFilter !== 'all' ||
    workflowCollectionFilter !== 'all';

  const resetWorkflowFilters = () => {
    setWorkflowQuery('');
    setWorkflowScopeFilter('all');
    setWorkflowHarnessFilter('all');
    setWorkflowCollectionFilter('all');
  };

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

  // Resolve a saved collection's workflows, extra attachments, and effective download harness
  const resolveCollectionBundle = (col: WorkflowCollection) => {
    const records: SavedWorkflowRecord[] = [];
    let missingCount = 0;
    for (const wfId of col.workflowIds) {
      const rec = workflowById.get(wfId);
      if (rec) {
        records.push(rec);
      } else {
        missingCount += 1;
      }
    }
    const extraDefinitions: MarkdownDefinition[] = [];
    for (const skillId of col.extraSkillIds || []) {
      const def = definitionById.get(skillId);
      if (def) extraDefinitions.push(def);
    }
    const extraMcpServers: McpServerConfig[] = [];
    for (const srvId of col.extraMcpServerIds || []) {
      const srv = mcpServerById.get(srvId);
      if (srv) extraMcpServers.push(srv);
    }
    const defaultHarness: ExportHarnessPreset =
      col.preferredHarness && col.preferredHarness !== 'auto'
        ? col.preferredHarness
        : resolveRecommendedExportHarness(records);
    const harness: ExportHarnessPreset =
      collectionHarnessOverrides[col.id] ?? defaultHarness;

    return {
      records,
      missingCount,
      extraDefinitions,
      extraMcpServers,
      defaultHarness,
      harness,
    };
  };

  // Auto-open collection preview when arriving via ?collection=<slug>
  useEffect(() => {
    if (!pendingCollectionParam || cloudSyncStatus === 'loading') return;
    const match = findCollectionByLinkParam(workflowCollections, pendingCollectionParam);
    if (match) {
      setHighlightedCollectionId(match.id);
      const { records, harness, extraDefinitions, extraMcpServers } =
        resolveCollectionBundle(match);
      if (records.length > 0) {
        const result = buildMultiWorkflowExportManifest(records, {
          harness,
          includePipelineJson,
          includeBothCopilotAndOpenCodeMcp: includeBothMcp,
          collectionName: match.name,
          collectionDescription: match.description,
          extraDefinitions,
          extraMcpServers,
        });
        if (result.entries.length > 0) {
          setPreviewPath(result.entries[0].path);
          setPreviewTarget({ kind: 'collection', collectionId: match.id });
        }
      }
      onClearCollectionParam?.();
    } else if (cloudSyncStatus === 'ready') {
      onNotify(`Collection "${pendingCollectionParam}" was not found.`);
      onClearCollectionParam?.();
    }
  }, [
    pendingCollectionParam,
    cloudSyncStatus,
    workflowCollections,
    workflowById,
    definitionById,
    mcpServerById,
  ]);

  // Esc key dismisses inline delete confirmations or preview modal
  useEffect(() => {
    if (!confirmDeleteCollectionId && !confirmDeleteWorkflowId && !previewTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewTarget) {
          setPreviewTarget(null);
        } else if (confirmDeleteCollectionId && !deletingCollectionId) {
          setConfirmDeleteCollectionId(null);
        } else if (confirmDeleteWorkflowId) {
          setConfirmDeleteWorkflowId(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmDeleteCollectionId, confirmDeleteWorkflowId, deletingCollectionId, previewTarget]);

  // Compute preview manifest for whichever target is currently open in the modal
  const activePreviewContext = useMemo(() => {
    if (!previewTarget) return null;
    if (previewTarget.kind === 'selection') {
      return {
        title: `Merged Workflow Bundle Preview (${mergedResult.summary.workflowCount} ${
          mergedResult.summary.workflowCount === 1 ? 'Workflow' : 'Workflows'
        })`,
        harness: effectiveExportHarness,
        result: mergedResult,
        recordCount: selectedRecords.length,
        customStem: undefined as string | undefined,
        collection: null as WorkflowCollection | null,
      };
    }
    const col = workflowCollections.find((c) => c.id === previewTarget.collectionId);
    if (!col) return null;
    const { records, harness, extraDefinitions, extraMcpServers } =
      resolveCollectionBundle(col);
    const result = buildMultiWorkflowExportManifest(records, {
      harness,
      includePipelineJson,
      includeBothCopilotAndOpenCodeMcp: includeBothMcp,
      collectionName: col.name,
      collectionDescription: col.description,
      extraDefinitions,
      extraMcpServers,
    });
    return {
      title: `${col.name} (${result.summary.workflowCount} ${
        result.summary.workflowCount === 1 ? 'Workflow' : 'Workflows'
      })`,
      harness,
      result,
      recordCount: records.length,
      customStem: col.slug || col.name,
      collection: col,
    };
  }, [
    previewTarget,
    mergedResult,
    effectiveExportHarness,
    selectedRecords.length,
    workflowCollections,
    workflowById,
    definitionById,
    mcpServerById,
    collectionHarnessOverrides,
    includePipelineJson,
    includeBothMcp,
  ]);

  const visibleWorkflowIds = useMemo(
    () => filteredWorkflows.map((w) => w.id),
    [filteredWorkflows],
  );
  const allVisibleSelected =
    visibleWorkflowIds.length > 0 &&
    visibleWorkflowIds.every((id) => validSelectedIds.includes(id));

  const toggleSelectVisible = () => {
    setSelectedIds((prev) =>
      computeBulkSelectUpdate(
        prev,
        visibleWorkflowIds,
        allVisibleSelected ? 'deselect-matching' : 'select-matching',
      ),
    );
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
    setDownloadingKey('selection');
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
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Could not package merged .zip archive.',
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleDownloadCollection = async (col: WorkflowCollection) => {
    const { records, harness, extraDefinitions, extraMcpServers } =
      resolveCollectionBundle(col);
    if (records.length === 0) {
      onNotify(`Collection "${col.name}" has no available workflows to download.`);
      return;
    }
    setDownloadingKey(col.id);
    try {
      const result = buildMultiWorkflowExportManifest(records, {
        harness,
        includePipelineJson,
        includeBothCopilotAndOpenCodeMcp: includeBothMcp,
        collectionName: col.name,
        collectionDescription: col.description,
        extraDefinitions,
        extraMcpServers,
      });
      const filename = await downloadMultiWorkflowZip(
        records.length,
        result.entries,
        harness,
        result.workflows[0]?.workflowId,
        col.slug || col.name,
      );
      onNotify(
        `Downloaded ${filename} (${records.length} ${
          records.length === 1 ? 'workflow' : 'workflows'
        }, ${result.summary.totalFiles} files)`,
      );
    } catch (error) {
      onNotify(
        error instanceof Error ? error.message : 'Could not package collection .zip archive.',
      );
    } finally {
      setDownloadingKey(null);
    }
  };

  const handleOpenSelectionPreview = () => {
    if (mergedResult.entries.length === 0) return;
    setPreviewPath(mergedResult.entries[0].path);
    setPreviewTarget({ kind: 'selection' });
  };

  const handleOpenCollectionPreview = (col: WorkflowCollection) => {
    const { records, harness, extraDefinitions, extraMcpServers } =
      resolveCollectionBundle(col);
    if (records.length === 0) return;
    const result = buildMultiWorkflowExportManifest(records, {
      harness,
      includePipelineJson,
      includeBothCopilotAndOpenCodeMcp: includeBothMcp,
      collectionName: col.name,
      collectionDescription: col.description,
      extraDefinitions,
      extraMcpServers,
    });
    if (result.entries.length === 0) return;
    setPreviewPath(result.entries[0].path);
    setPreviewTarget({ kind: 'collection', collectionId: col.id });
  };

  const handleCopyCollectionLink = async (col: WorkflowCollection) => {
    const shareUrl = buildCollectionShareUrl(
      window.location.origin,
      window.location.pathname,
      col.slug || col.id,
    );
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      const textarea = document.createElement('textarea');
      textarea.value = shareUrl;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
        copied = true;
      } finally {
        document.body.removeChild(textarea);
      }
    }
    if (copied) {
      setCopiedCollectionId(col.id);
      window.setTimeout(() => {
        setCopiedCollectionId((prev) => (prev === col.id ? null : prev));
      }, 1600);
      onNotify(`Copied share link for "${col.name}"`);
    } else {
      onNotify(`Share URL: ${shareUrl}`);
    }
  };

  const openCreateCollection = (preselectedWorkflowIds?: string[]) => {
    if (!canContribute) {
      onRequestSignIn?.();
      return;
    }
    setCollectionModal({
      open: true,
      collection: null,
      duplicateFrom: null,
      initialWorkflowIds: preselectedWorkflowIds,
    });
  };

  const openDuplicateCollection = (col: WorkflowCollection) => {
    if (!canContribute) {
      onRequestSignIn?.();
      return;
    }
    setCollectionModal({
      open: true,
      collection: null,
      duplicateFrom: col,
    });
  };

  const handleConfirmDeleteCollection = async (col: WorkflowCollection) => {
    if (!onDeleteWorkflowCollection) return;
    setDeletingCollectionId(col.id);
    try {
      await onDeleteWorkflowCollection(col.id);
    } finally {
      setDeletingCollectionId(null);
      setConfirmDeleteCollectionId(null);
    }
  };

  const activePreviewEntry = activePreviewContext
    ? activePreviewContext.result.entries.find((e) => e.path === previewPath) ||
      activePreviewContext.result.entries[0]
    : null;
  const harnessMeta = getHarnessPresetMeta(effectiveExportHarness);
  const previewHarnessMeta = activePreviewContext
    ? getHarnessPresetMeta(activePreviewContext.harness)
    : harnessMeta;

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
        {/* Page Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <h1 className="font-display text-xl font-bold text-slate-900 dark:text-slate-100">
            Workflows
          </h1>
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

        {/* Section 1: Persistent Workflow Collections */}
        <section
          aria-labelledby="workflow-collections-heading"
          data-testid="workflow-collections-section"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers
                className="w-4 h-4 text-slate-500 dark:text-slate-400"
                aria-hidden="true"
              />
              <h2
                id="workflow-collections-heading"
                className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Workflow Collections ({workflowCollections.length})
              </h2>
            </div>

            {onSaveWorkflowCollection && (
              <button
                type="button"
                data-testid="new-collection-btn"
                onClick={() => openCreateCollection(validSelectedIds)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                  canContribute
                    ? 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                    : 'text-slate-600 dark:text-slate-300 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
                title={
                  canContribute
                    ? 'Create a shared workflow collection for one-click merged download'
                    : 'Sign in with Google to create a shared workflow collection'
                }
              >
                {canContribute ? (
                  <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Lock className="w-3 h-3" aria-hidden="true" />
                )}
                {canContribute ? 'New Collection' : 'Sign in to Create'}
              </button>
            )}
          </div>

          {workflowCollections.length === 0 ? (
            <div
              data-testid="workflow-collections-empty"
              className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-4 flex flex-wrap items-center justify-between gap-3"
            >
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No saved collections yet. Group workflows so your team can download them together.
              </p>
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
              {workflowCollections.map((col) => {
                const {
                  records,
                  missingCount,
                  extraDefinitions,
                  extraMcpServers,
                  harness,
                } = resolveCollectionBundle(col);
                const canEditThis = canEditCollection ? canEditCollection(col.id) : false;
                const canDeleteThis = canDeleteCollection
                  ? canDeleteCollection(col.id)
                  : false;
                const isBusy = downloadingKey === col.id;
                const isConfirmingDelete = confirmDeleteCollectionId === col.id;
                const isDeletingThis = deletingCollectionId === col.id;
                const isHighlighted = highlightedCollectionId === col.id;

                return (
                  <div
                    key={col.id}
                    data-testid={`collection-row-${col.slug}`}
                    className={`px-4 py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors ${
                      isHighlighted
                        ? 'bg-blue-50/40 dark:bg-blue-950/25'
                        : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/30'
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {col.name}
                        </span>
                        <code className="font-mono text-[11.5px] text-slate-500 dark:text-slate-400">
                          {col.slug}
                        </code>
                      </div>

                      {col.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                          {col.description}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                        <span>
                          {records.length}{' '}
                          {records.length === 1 ? 'workflow' : 'workflows'}
                        </span>
                        {extraMcpServers.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>+{extraMcpServers.length} MCP</span>
                          </>
                        )}
                        {extraDefinitions.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>
                              +{extraDefinitions.length}{' '}
                              {extraDefinitions.length === 1 ? 'skill' : 'skills'}
                            </span>
                          </>
                        )}
                        {records.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-md font-sans text-slate-600 dark:text-slate-300">
                              {records
                                .map((r) => r.state.workflow.title || r.state.workflow.slug)
                                .join(', ')}
                            </span>
                          </>
                        )}
                        {missingCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 font-sans">
                            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                            {missingCount} unavailable
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      {isConfirmingDelete ? (
                        <div
                          data-testid={`collection-delete-confirm-${col.slug}`}
                          className="flex items-center gap-2 pl-2"
                        >
                          <span className="text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
                            Delete collection?
                          </span>
                          <button
                            type="button"
                            data-testid={`collection-delete-confirm-yes-${col.slug}`}
                            disabled={isDeletingThis}
                            onClick={() => void handleConfirmDeleteCollection(col)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
                          >
                            {isDeletingThis ? 'Deleting...' : 'Delete'}
                          </button>
                          <button
                            type="button"
                            disabled={isDeletingThis}
                            onClick={() => setConfirmDeleteCollectionId(null)}
                            className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <select
                            aria-label={`Export layout for ${col.name}`}
                            data-testid={`collection-harness-${col.slug}`}
                            value={harness}
                            onChange={(e) =>
                              setCollectionHarnessOverrides((prev) => ({
                                ...prev,
                                [col.id]: e.target.value as ExportHarnessPreset,
                              }))
                            }
                            className="px-2 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                          >
                            {HARNESS_PRESETS.map((preset) => (
                              <option key={preset.id} value={preset.id}>
                                {preset.shortLabel}
                              </option>
                            ))}
                          </select>

                          <button
                            type="button"
                            data-testid={`collection-preview-${col.slug}`}
                            disabled={records.length === 0}
                            onClick={() => handleOpenCollectionPreview(col)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap"
                          >
                            <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            Preview
                          </button>

                          <button
                            type="button"
                            data-testid={`collection-download-${col.slug}`}
                            disabled={records.length === 0 || isBusy}
                            onClick={() => void handleDownloadCollection(col)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            {isBusy ? 'Packaging...' : 'Download .zip'}
                          </button>

                          <button
                            type="button"
                            data-testid={`collection-share-${col.slug}`}
                            onClick={() => void handleCopyCollectionLink(col)}
                            aria-label={`Copy share link for ${col.name}`}
                            title="Copy direct share link"
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                          >
                            {copiedCollectionId === col.id ? (
                              <Check
                                className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400"
                                aria-hidden="true"
                              />
                            ) : (
                              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>

                          {onSaveWorkflowCollection && (
                            <button
                              type="button"
                              data-testid={`collection-duplicate-${col.slug}`}
                              onClick={() => openDuplicateCollection(col)}
                              aria-label={`Duplicate collection ${col.name}`}
                              title={
                                canContribute
                                  ? 'Duplicate collection to create your own variant'
                                  : 'Sign in with Google to duplicate this collection'
                              }
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                            >
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}

                          {canEditThis && onSaveWorkflowCollection && (
                            <button
                              type="button"
                              data-testid={`collection-edit-${col.slug}`}
                              onClick={() =>
                                setCollectionModal({
                                  open: true,
                                  collection: col,
                                  duplicateFrom: null,
                                })
                              }
                              aria-label={`Edit collection ${col.name}`}
                              title="Edit collection"
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}

                          {canDeleteThis && onDeleteWorkflowCollection && (
                            <button
                              type="button"
                              data-testid={`collection-delete-${col.slug}`}
                              onClick={() => setConfirmDeleteCollectionId(col.id)}
                              aria-label={`Delete collection ${col.name}`}
                              title="Delete collection"
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Section 2: Current Draft & Shared Workflows + Multi-Workflow Merged Download */}
        <section aria-labelledby="saved-workflows-heading" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2
              id="saved-workflows-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Current Draft &amp; Shared Workflows ({syncedWorkflows.length})
            </h2>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            {/* Search & Filter Bar */}
            <div
              data-testid="workflows-filter-bar"
              className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center gap-2.5 rounded-t-lg"
            >
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  data-testid="workflows-search-input"
                  value={workflowQuery}
                  onChange={(e) => setWorkflowQuery(e.target.value)}
                  placeholder="Search workflows by name, ID, or description..."
                  aria-label="Search workflows"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 focus:outline-none focus:bg-white dark:focus:bg-slate-800 focus:border-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  aria-label="Filter workflows by ownership or status"
                  data-testid="workflows-scope-filter"
                  value={workflowScopeFilter}
                  onChange={(e) =>
                    setWorkflowScopeFilter(
                      e.target.value as Exclude<WorkflowScopeFilter, 'selected'>,
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                >
                  <option value="all">All status</option>
                  <option value="mine">Mine</option>
                  <option value="shared">Shared DB</option>
                  <option value="draft">Local draft</option>
                </select>

                <select
                  aria-label="Filter workflows by harness"
                  data-testid="workflows-harness-filter"
                  value={workflowHarnessFilter}
                  onChange={(e) =>
                    setWorkflowHarnessFilter(e.target.value as WorkflowHarnessFilter)
                  }
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                >
                  <option value="all">All harnesses</option>
                  <option value="opencode">OpenCode</option>
                  <option value="github-claude">GitHub / Claude</option>
                </select>

                <select
                  aria-label="Filter workflows by collection"
                  data-testid="workflows-collection-filter"
                  value={workflowCollectionFilter}
                  onChange={(e) =>
                    setWorkflowCollectionFilter(
                      e.target.value as WorkflowCollectionFilter,
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600 max-w-[190px]"
                >
                  <option value="all">All collections</option>
                  <option value="none">Not in any collection</option>
                  {workflowCollections.map((col) => (
                    <option key={col.id} value={col.id}>
                      In: {col.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort workflows"
                  data-testid="workflows-sort-select"
                  value={workflowSort}
                  onChange={(e) =>
                    setWorkflowSort(
                      e.target.value as Exclude<WorkflowSortOption, 'selected-first'>,
                    )
                  }
                  className="px-2.5 py-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-200 focus:outline-none focus:border-blue-600"
                >
                  <option value="updated-desc">Recently updated</option>
                  <option value="title-asc">Name A–Z</option>
                </select>

                {hasActiveWorkflowFilter && (
                  <button
                    type="button"
                    data-testid="workflows-reset-filters-btn"
                    onClick={resetWorkflowFilters}
                    className="px-2 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {/* Multi-select & Merged Download Toolbar */}
            <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allVisibleSelected}
                    disabled={visibleWorkflowIds.length === 0}
                    onChange={toggleSelectVisible}
                    aria-label={
                      hasActiveWorkflowFilter
                        ? 'Select all matching workflows'
                        : 'Select all workflows for merged download'
                    }
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600 focus:ring-blue-600 disabled:opacity-50"
                  />
                  <span className="font-mono tabular-nums">
                    {validSelectedIds.length} of {syncedWorkflows.length} selected
                  </span>
                </label>

                {hasActiveWorkflowFilter && (
                  <span
                    data-testid="workflows-filtered-count"
                    className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400"
                  >
                    Showing {filteredWorkflows.length} of {syncedWorkflows.length}
                  </span>
                )}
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

                {onAssignWorkflowsToCollection && (
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="bulk-add-to-collection-btn"
                      disabled={selectedRecords.length === 0}
                      aria-expanded={bulkCollectionPopoverOpen}
                      aria-haspopup="dialog"
                      onClick={() => {
                        setRowCollectionPopoverId(null);
                        setBulkCollectionPopoverOpen((prev) => !prev);
                      }}
                      title="Add selected workflows to an existing collection"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap"
                    >
                      <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                      Add to Collection
                      <ChevronDown className="w-3 h-3 text-slate-400" aria-hidden="true" />
                    </button>

                    {bulkCollectionPopoverOpen && (
                      <AddToCollectionPopover
                        targetWorkflowIds={validSelectedIds}
                        mode="add"
                        collections={workflowCollections}
                        canContribute={canContribute}
                        canEditCollection={canEditCollection}
                        onAssignToCollection={onAssignWorkflowsToCollection}
                        onCreateNewCollection={(ids) => openCreateCollection(ids)}
                        onRequestSignIn={onRequestSignIn}
                        onClose={() => setBulkCollectionPopoverOpen(false)}
                        testId="bulk-add-to-collection-popover"
                      />
                    )}
                  </div>
                )}

                {onSaveWorkflowCollection && (
                  <button
                    type="button"
                    data-testid="save-as-collection-btn"
                    disabled={selectedRecords.length === 0}
                    onClick={() => openCreateCollection(validSelectedIds)}
                    title={
                      canContribute
                        ? 'Save selected workflows as a new reusable collection'
                        : 'Sign in with Google to save a workflow collection'
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap"
                  >
                    {canContribute ? (
                      <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3 h-3" aria-hidden="true" />
                    )}
                    Save as Collection
                  </button>
                )}

                <button
                  type="button"
                  data-testid="preview-merged-workflows-btn"
                  disabled={selectedRecords.length === 0}
                  onClick={handleOpenSelectionPreview}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors disabled:opacity-45 whitespace-nowrap"
                >
                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  Preview Merged
                </button>

                <button
                  type="button"
                  data-testid="download-merged-workflows-btn"
                  disabled={selectedRecords.length === 0 || downloadingKey === 'selection'}
                  onClick={() => void handleDownloadMerged()}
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
                  {mergedResult.summary.binaryFileCount > 0
                    ? ` · ${mergedResult.summary.binaryFileCount} ${
                        mergedResult.summary.binaryFileCount === 1 ? 'asset' : 'assets'
                      }`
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
                      {mergedResult.harnessMismatches.length === 1
                        ? 'workflow targets'
                        : 'workflows target'}{' '}
                      a different harness than {harnessMeta.shortLabel}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Saved Workflow Rows */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredWorkflows.length === 0 ? (
                <div
                  data-testid="workflows-empty-filtered"
                  className="px-4 py-8 text-center space-y-2 rounded-b-lg"
                >
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No workflows match your current search or filters.
                  </p>
                  {hasActiveWorkflowFilter && (
                    <button
                      type="button"
                      onClick={resetWorkflowFilters}
                      className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                    >
                      Reset filters
                    </button>
                  )}
                </div>
              ) : (
              filteredWorkflows.map((rec, rowIdx) => {
                const isActive = rec.id === workspace.activeWorkflowId;
                const isSelected = validSelectedIds.includes(rec.id);
                const isEditing = editingId === rec.id;
                const isLastRow = rowIdx === filteredWorkflows.length - 1;
                const wfSlug = slugify(
                  rec.state.workflow.slug || rec.state.workflow.title || rec.id,
                );
                const wfHarness = rec.state.workflow.targetHarness || 'opencode';
                const mcpCount = (rec.state.workflow.mcpServerIds || []).length;
                const published = isWorkflowPublished ? isWorkflowPublished(rec.id) : false;
                const canRenameThis = isActive || !canEditWorkflow || canEditWorkflow(rec.id);
                const canDeleteThis = published
                  ? canDeleteWorkflow
                    ? canDeleteWorkflow(rec.id)
                    : false
                  : false;
                const memberCollections = membershipMap.get(rec.id) || [];
                const visibleMemberCollections = memberCollections.slice(0, 3);
                const hiddenMemberCount = memberCollections.length - visibleMemberCollections.length;

                return (
                  <div
                    key={rec.id}
                    data-testid={`workflow-row-${wfSlug}`}
                    className={`px-4 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                      isLastRow ? 'rounded-b-lg' : ''
                    } ${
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
                          {memberCollections.length > 0 && (
                            <div
                              data-testid={`workflow-collections-${wfSlug}`}
                              className="mt-1.5 flex flex-wrap items-center gap-1.5"
                            >
                              {visibleMemberCollections.map((col) => {
                                const isFilteredByThis = workflowCollectionFilter === col.id;
                                return (
                                  <button
                                    key={col.id}
                                    type="button"
                                    aria-pressed={isFilteredByThis}
                                    onClick={() =>
                                      setWorkflowCollectionFilter((prev) =>
                                        prev === col.id ? 'all' : col.id,
                                      )
                                    }
                                    title={
                                      isFilteredByThis
                                        ? `Showing workflows in "${col.name}" — click to clear filter`
                                        : `Filter workflows in collection "${col.name}"`
                                    }
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                                      isFilteredByThis
                                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-300 dark:border-blue-700 text-blue-700 dark:text-blue-300'
                                        : 'bg-slate-50 dark:bg-slate-800/70 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                                    }`}
                                  >
                                    <Layers className="w-2.5 h-2.5 shrink-0 opacity-70" aria-hidden="true" />
                                    {col.name}
                                  </button>
                                );
                              })}
                              {hiddenMemberCount > 0 && (
                                <span
                                  title={memberCollections.map((c) => c.name).join(', ')}
                                  className="text-[11px] font-mono text-slate-400 dark:text-slate-500"
                                >
                                  +{hiddenMemberCount} more
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {!isEditing && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-7 md:pl-0 shrink-0">
                        {confirmDeleteWorkflowId === rec.id ? (
                          <div
                            data-testid={`workflow-delete-confirm-${wfSlug}`}
                            className="flex items-center gap-2 pl-2"
                          >
                            <span className="text-xs font-medium text-red-700 dark:text-red-400 whitespace-nowrap">
                              Delete workflow?
                            </span>
                            <button
                              type="button"
                              data-testid={`workflow-delete-confirm-yes-${wfSlug}`}
                              onClick={() => {
                                setConfirmDeleteWorkflowId(null);
                                onDeleteWorkflow(rec.id);
                              }}
                              className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-md transition-colors whitespace-nowrap"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteWorkflowId(null)}
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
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
                            {onAssignWorkflowsToCollection && (
                              <div className="relative">
                                <button
                                  type="button"
                                  data-testid={`workflow-add-collection-${wfSlug}`}
                                  aria-expanded={rowCollectionPopoverId === rec.id}
                                  aria-haspopup="dialog"
                                  aria-label={`Manage collections for ${rec.state.workflow.title}`}
                                  title={
                                    memberCollections.length > 0
                                      ? `In ${memberCollections.length} ${memberCollections.length === 1 ? 'collection' : 'collections'} — manage collections`
                                      : 'Add to collection'
                                  }
                                  onClick={() => {
                                    setBulkCollectionPopoverOpen(false);
                                    setRowCollectionPopoverId((prev) =>
                                      prev === rec.id ? null : rec.id,
                                    );
                                  }}
                                  className={`p-1.5 rounded-md transition-colors ${
                                    memberCollections.length > 0
                                      ? 'text-blue-700 dark:text-blue-400 bg-blue-50/70 dark:bg-blue-950/40 hover:bg-blue-100/70 dark:hover:bg-blue-950'
                                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
                                  }`}
                                >
                                  <Layers className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>

                                {rowCollectionPopoverId === rec.id && (
                                  <AddToCollectionPopover
                                    targetWorkflowIds={[rec.id]}
                                    mode="toggle"
                                    collections={workflowCollections}
                                    canContribute={canContribute}
                                    canEditCollection={canEditCollection}
                                    onAssignToCollection={onAssignWorkflowsToCollection}
                                    onCreateNewCollection={(ids) => openCreateCollection(ids)}
                                    onRequestSignIn={onRequestSignIn}
                                    onClose={() => setRowCollectionPopoverId(null)}
                                    testId={`workflow-collection-popover-${wfSlug}`}
                                  />
                                )}
                              </div>
                            )}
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
                                data-testid={`workflow-delete-${wfSlug}`}
                                onClick={() => setConfirmDeleteWorkflowId(rec.id)}
                                aria-label={`Delete ${rec.state.workflow.title}`}
                                title="Delete published workflow from shared database"
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md transition-colors"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
              )}
            </div>
          </div>
        </section>

        {/* Section 3: Create New Workflow from Template or Blank */}
        <section
          aria-labelledby="workflow-templates-heading"
          className="space-y-4 pt-2 border-t border-slate-200 dark:border-slate-800"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2
              id="workflow-templates-heading"
              className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100"
            >
              Create from Template
            </h2>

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

                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
                    <p className="text-[11px] font-mono leading-relaxed text-slate-500 dark:text-slate-400">
                      {sample.stations.map((s) => s.label).join(' → ')}
                    </p>
                    <div className="flex items-center justify-end gap-2">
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
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Start Blank Workflow
              </h3>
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
                  Import <code className="font-mono text-[11px]">.zip</code>,{' '}
                  <code className="font-mono text-[11px]">.opencode</code>/
                  <code className="font-mono text-[11px]">.claude</code>/
                  <code className="font-mono text-[11px]">.github</code> folder,{' '}
                  <code className="font-mono text-[11px]">WORKFLOW.md</code>, or JSON.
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

      {/* Create / Edit / Duplicate Workflow Collection Modal */}
      {collectionModal.open && onSaveWorkflowCollection && (
        <WorkflowCollectionModal
          initialCollection={collectionModal.collection}
          duplicateFrom={collectionModal.duplicateFrom}
          initialWorkflowIds={collectionModal.initialWorkflowIds}
          workflows={syncedWorkflows}
          availableSkills={availableSkills}
          availableMcpServers={availableMcpServers}
          isWorkflowPublished={isWorkflowPublished}
          isWorkflowOwnedByUser={canDeleteWorkflow}
          onSave={onSaveWorkflowCollection}
          onClose={() => setCollectionModal({ open: false })}
        />
      )}

      {/* Merged Multi-Workflow Bundle Preview Modal */}
      {activePreviewContext && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="merged-export-preview-title"
          data-testid="merged-export-preview-modal"
          className="fixed inset-0 z-50 bg-slate-900/50 dark:bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-6"
          onClick={() => setPreviewTarget(null)}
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
                  {activePreviewContext.title}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                  {activePreviewContext.result.summary.totalFiles} files ·{' '}
                  {formatBytes(activePreviewContext.result.summary.totalBytes)} ·{' '}
                  {previewHarnessMeta.label}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {activePreviewContext.collection && (
                  <button
                    type="button"
                    data-testid="preview-copy-link-btn"
                    onClick={() =>
                      void handleCopyCollectionLink(activePreviewContext.collection!)
                    }
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap"
                  >
                    {copiedCollectionId === activePreviewContext.collection.id ? (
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
                  onClick={() => setPreviewTarget(null)}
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
                    value={activePreviewContext.harness}
                    onChange={(e) => {
                      const nextHarness = e.target.value as ExportHarnessPreset;
                      if (activePreviewContext.collection) {
                        setCollectionHarnessOverrides((prev) => ({
                          ...prev,
                          [activePreviewContext.collection!.id]: nextHarness,
                        }));
                      } else {
                        setCustomExportHarness(nextHarness);
                      }
                    }}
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
                    onChange={(e) => setIncludePipelineJson(e.target.checked)}
                    className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                  />
                  Include {activePreviewContext.recordCount > 1 ? 'pipelines.json' : 'pipeline.json'}
                </label>
                <label className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBothMcp}
                    onChange={(e) => setIncludeBothMcp(e.target.checked)}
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
            {(activePreviewContext.result.harnessMismatches.length > 0 ||
              activePreviewContext.result.mcpHarnessWarnings.length > 0) && (
              <div
                data-testid="preview-harness-warning"
                className="px-5 py-2 border-b border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-amber-800 dark:text-amber-300 shrink-0"
              >
                {activePreviewContext.result.harnessMismatches.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    {activePreviewContext.result.harnessMismatches.length}{' '}
                    {activePreviewContext.result.harnessMismatches.length === 1
                      ? 'workflow targets'
                      : 'workflows target'}{' '}
                    a different harness than {previewHarnessMeta.shortLabel}
                  </span>
                )}
                {activePreviewContext.result.mcpHarnessWarnings.length > 0 && (
                  <span className="inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    MCP missing {previewHarnessMeta.shortLabel} config:{' '}
                    {activePreviewContext.result.mcpHarnessWarnings
                      .map((w) => w.name)
                      .join(', ')}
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
                {activePreviewContext.result.entries.map((entry) => {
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
                          <Paperclip className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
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
                onClick={() => setPreviewTarget(null)}
                className="px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white rounded-md"
              >
                Close
              </button>
              <button
                type="button"
                data-testid="merged-preview-download-btn"
                disabled={downloadingKey !== null}
                onClick={() => {
                  if (activePreviewContext.collection) {
                    void handleDownloadCollection(activePreviewContext.collection);
                  } else {
                    void handleDownloadMerged();
                  }
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                {activePreviewContext.collection ? 'Download Collection .zip' : 'Download Merged .zip'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
