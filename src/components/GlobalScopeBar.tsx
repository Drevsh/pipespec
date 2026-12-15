import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  ChevronDown,
  CloudUpload,
  FileCode2,
  FilePlus2,
  Globe,
  HardDrive,
  Layers,
  Paperclip,
  Plus,
  Search,
  Server,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import type {
  BinaryFileAsset,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
  WorkflowHarness,
} from '../types/pipeline';
import { formatBinaryFileSize } from '../utils/binaryFiles';
import { hasNativeFileDrag, readLibraryFileDrag } from '../utils/droppedBinaryFiles';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';
import {
  checkMcpServerHarnessCompatibility,
  evaluateMcpServer,
} from '../utils/mcpConfig';
import { resolveSkillLinkedFilesForSkillIds } from '../utils/skillAttachments';
import type { SavedWorkflowRecord } from '../utils/workspaceStore';
import { AddToCollectionPopover } from './AddToCollectionPopover';
import { WorkspaceSwitcherPopover } from './WorkspaceSwitcherPopover';

interface GlobalScopeBarProps {
  workflowTitle: string;
  targetHarness: WorkflowHarness;
  definitions: MarkdownDefinition[];
  mcpServers?: McpServerConfig[];
  binaryFiles?: BinaryFileAsset[];
  globalAgentIds: string[];
  globalSkillIds: string[];
  globalBinaryFileIds?: string[];
  workflowMcpServerIds?: string[];
  workflowPolicyIds: string[];
  workflows: SavedWorkflowRecord[];
  activeWorkflowId: string;
  canContribute?: boolean;
  isActiveWorkflowPublished?: boolean;
  hasUnpublishedChanges?: boolean;
  canEditActiveWorkflow?: boolean;
  onPublishActiveWorkflow?: () => Promise<void>;
  onRequestSignIn?: () => void;
  workflowCollections?: WorkflowCollection[];
  canEditCollection?: (collectionId: string) => boolean;
  onAssignWorkflowToCollection?: (
    collectionId: string,
    workflowIds: string[],
    mode: 'toggle' | 'add',
  ) => Promise<boolean>;
  onOpenNewCollectionForActive?: () => void;
  draggingDefinition?: MarkdownDefinition | null;
  isTouchDropTarget?: boolean;
  onDragEndDefinition?: () => void;
  onAssignGlobal: (defId: string, kind: DefinitionKind) => void;
  onRemoveGlobal: (defId: string, kind: DefinitionKind) => void;
  onInspectDefinition?: (def: MarkdownDefinition) => void;
  onEditMcpServer?: (server: McpServerConfig) => void;
  onEditBinaryFile?: (file: BinaryFileAsset) => void;
  onToggleWorkflowBinaryFile?: (fileId: string) => void;
  onDropBinaryFiles?: (files: File[]) => void;
  onUploadBinaryFile?: () => void;
  onToggleWorkflowMcp?: (serverId: string) => void;
  onCreateMcpServer?: () => void;
  onSelectWorkflowSettings: () => void;
  onOpenNewWorkflow: () => void;
  onOpenCommandPalette?: () => void;
  onSwitchWorkflow: (id: string) => void;
  onDuplicateWorkflow: (id: string) => void;
  onDeleteWorkflow: (id: string) => void;
  onExportWorkspaceBackup: () => void;
  onImportWorkspaceBackup: (file: File) => void;
}

export function GlobalScopeBar({
  workflowTitle,
  targetHarness,
  definitions,
  mcpServers = [],
  binaryFiles = [],
  globalAgentIds,
  globalSkillIds,
  globalBinaryFileIds = [],
  workflowMcpServerIds = [],
  workflowPolicyIds,
  workflows,
  activeWorkflowId,
  canContribute = false,
  isActiveWorkflowPublished = false,
  hasUnpublishedChanges = false,
  canEditActiveWorkflow = false,
  onPublishActiveWorkflow,
  onRequestSignIn,
  workflowCollections = [],
  canEditCollection,
  onAssignWorkflowToCollection,
  onOpenNewCollectionForActive,
  draggingDefinition = null,
  isTouchDropTarget = false,
  onDragEndDefinition,
  onAssignGlobal,
  onRemoveGlobal,
  onInspectDefinition,
  onEditMcpServer,
  onEditBinaryFile,
  onToggleWorkflowBinaryFile,
  onDropBinaryFiles,
  onUploadBinaryFile,
  onToggleWorkflowMcp,
  onCreateMcpServer,
  onSelectWorkflowSettings,
  onOpenNewWorkflow,
  onOpenCommandPalette,
  onSwitchWorkflow,
  onDuplicateWorkflow,
  onDeleteWorkflow,
  onExportWorkspaceBackup,
  onImportWorkspaceBackup,
}: GlobalScopeBarProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [isExternalDrag, setIsExternalDrag] = useState(false);
  const [scopePopoverOpen, setScopePopoverOpen] = useState(false);
  const [collectionPopoverOpen, setCollectionPopoverOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const scopePopoverRef = useRef<HTMLDivElement>(null);
  const activeCollectionCount = workflowCollections.filter((col) =>
    col.workflowIds.includes(activeWorkflowId),
  ).length;

  useEffect(() => {
    if (!scopePopoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        scopePopoverRef.current &&
        !scopePopoverRef.current.contains(e.target as Node | null)
      ) {
        setScopePopoverOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setScopePopoverOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [scopePopoverOpen]);

  const defMap = new Map(definitions.map((d) => [d.id, d]));
  const globalAgents = globalAgentIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const globalSkills = globalSkillIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const workflowPolicies = workflowPolicyIds.map((id) => defMap.get(id)).filter((d): d is MarkdownDefinition => Boolean(d));
  const mcpMap = new Map(mcpServers.map((s) => [s.id, s]));
  const assignedMcpServers = workflowMcpServerIds
    .map((id) => mcpMap.get(id))
    .filter((s): s is McpServerConfig => Boolean(s));
  const unassignedMcpServers = mcpServers.filter(
    (s) => !workflowMcpServerIds.includes(s.id),
  );

  const binaryMap = new Map(binaryFiles.map((f) => [f.id, f]));
  const assignedBinaryFiles = globalBinaryFileIds
    .map((id) => binaryMap.get(id))
    .filter((f): f is BinaryFileAsset => Boolean(f));
  const globalSkillLinkedFiles = resolveSkillLinkedFilesForSkillIds(
    globalSkillIds,
    definitions,
    binaryFiles,
  );
  const unassignedBinaryFiles = binaryFiles.filter(
    (f) => !globalBinaryFileIds.includes(f.id),
  );

  const attachedGlobalItems: { def: MarkdownDefinition; kind: 'agent' | 'skill' | 'workflow' }[] = [
    ...globalAgents.map((def) => ({ def, kind: 'agent' as const })),
    ...globalSkills.map((def) => ({ def, kind: 'skill' as const })),
    ...workflowPolicies.map((def) => ({ def, kind: 'workflow' as const })),
  ];

  const totalGlobalCount =
    attachedGlobalItems.length + assignedMcpServers.length + assignedBinaryFiles.length;

  const globalBreakdownParts = [
    globalAgents.length > 0
      ? `${globalAgents.length} ${globalAgents.length === 1 ? 'agent' : 'agents'}`
      : null,
    globalSkills.length > 0
      ? `${globalSkills.length} ${globalSkills.length === 1 ? 'skill' : 'skills'}`
      : null,
    workflowPolicies.length > 0
      ? `${workflowPolicies.length} ${workflowPolicies.length === 1 ? 'policy' : 'policies'}`
      : null,
    assignedMcpServers.length > 0 ? `${assignedMcpServers.length} MCP` : null,
    assignedBinaryFiles.length > 0
      ? `${assignedBinaryFiles.length} ${assignedBinaryFiles.length === 1 ? 'file' : 'files'}`
      : null,
  ].filter(Boolean);

  const globalBreakdownTooltip =
    globalBreakdownParts.length > 0
      ? `Workflow-wide scope: ${globalBreakdownParts.join(' · ')}`
      : 'Manage workflow-wide agents, skills, policies, MCP servers, and files';

  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  const availableToAdd = definitions.filter((d) => {
    if (!isDefinitionCompatibleWithHarness(d, targetHarness)) return false;
    if (d.kind === 'agent') return !globalAgentIds.includes(d.id);
    if (d.kind === 'skill') return !globalSkillIds.includes(d.id);
    if (d.kind === 'workflow') return !workflowPolicyIds.includes(d.id);
    return false;
  });

  const canAcceptDrag = (e: React.DragEvent) => {
    if (draggingDefinition) {
      return (
        (draggingDefinition.kind === 'agent' ||
          draggingDefinition.kind === 'skill' ||
          draggingDefinition.kind === 'workflow') &&
        isDefinitionCompatibleWithHarness(draggingDefinition, targetHarness)
      );
    }
    const types = Array.from(e.dataTransfer.types || []);
    return types.includes('application/x-pipespec-def') || types.includes('application/x-pipespec-file') ||
      types.includes('text/plain') || hasNativeFileDrag(e.dataTransfer);
  };

  const handleDragEnter = (e: React.DragEvent) => {
    if (canAcceptDrag(e)) {
      e.preventDefault();
      setIsDragOver(true);
      setIsExternalDrag(hasNativeFileDrag(e.dataTransfer));
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    if (canAcceptDrag(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setIsDragOver(true);
      setIsExternalDrag(hasNativeFileDrag(e.dataTransfer));
    }
  };

  const handleDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOver(false);
      setIsExternalDrag(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    setIsExternalDrag(false);
    onDragEndDefinition?.();

    if (hasNativeFileDrag(e.dataTransfer)) {
      onDropBinaryFiles?.(Array.from(e.dataTransfer.files));
      return;
    }
    const fileId = readLibraryFileDrag(e.dataTransfer);
    if (fileId) {
      if (!globalBinaryFileIds.includes(fileId) && binaryFiles.some((file) => file.id === fileId)) {
        onToggleWorkflowBinaryFile?.(fileId);
      }
      return;
    }

    let payload: { id: string; kind: DefinitionKind } | null = null;
    const raw = e.dataTransfer.getData('application/x-pipespec-def');
    if (raw) {
      try {
        payload = JSON.parse(raw) as { id: string; kind: DefinitionKind };
      } catch {
        // fallback below
      }
    }
    if (!payload) {
      const plain = e.dataTransfer.getData('text/plain');
      if (plain && plain.startsWith('pipespec:')) {
        const [, kind, ...rest] = plain.split(':');
        const id = rest.join(':');
        if (id && (kind === 'agent' || kind === 'skill' || kind === 'workflow')) {
          payload = { id, kind };
        }
      }
    }
    if (!payload && draggingDefinition) {
      payload = { id: draggingDefinition.id, kind: draggingDefinition.kind };
    }

    if (
      payload &&
      (payload.kind === 'agent' || payload.kind === 'skill' || payload.kind === 'workflow')
    ) {
      onAssignGlobal(payload.id, payload.kind);
    }
  };

  const renderItemIcon = (kind: 'agent' | 'skill' | 'workflow') => {
    if (kind === 'agent') {
      return <Bot className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />;
    }
    if (kind === 'skill') {
      return <Sparkles className="w-3 h-3 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />;
    }
    return <FileCode2 className="w-3 h-3 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />;
  };

  const activeDropHighlight = isDragOver || isTouchDropTarget;
  const modKey =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
      ? '⌘K'
      : 'Ctrl+K';

  return (
    <div
      data-testid="global-workflow-scope"
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`shrink-0 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-1.5 transition-colors ${
        activeDropHighlight
          ? 'bg-blue-50 dark:bg-blue-950/40 ring-1 ring-inset ring-blue-600'
          : 'bg-white dark:bg-slate-900'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        {/* Left: Workspace Switcher + Harness + Local/Shared DB status */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="relative min-w-0 max-w-full sm:max-w-[240px] lg:max-w-[300px]">
            <button
              type="button"
              data-testid="workspace-switcher-button"
              aria-expanded={switcherOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setScopePopoverOpen(false);
                setCollectionPopoverOpen(false);
                setSwitcherOpen((prev) => !prev);
              }}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 max-w-full"
              title="Switch, duplicate, or back up saved workflows"
            >
              <span className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100 truncate min-w-0">
                {workflowTitle || 'Untitled AI Pipeline'}
              </span>
              {workflows.length > 1 && (
                <span className="font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400 shrink-0">
                  ({workflows.length})
                </span>
              )}
              <ChevronDown
                className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                aria-hidden="true"
              />
            </button>

            {switcherOpen && (
              <WorkspaceSwitcherPopover
                workflows={workflows}
                activeWorkflowId={activeWorkflowId}
                onSelectWorkflow={onSwitchWorkflow}
                onDuplicateWorkflow={onDuplicateWorkflow}
                onDeleteWorkflow={onDeleteWorkflow}
                onOpenNewWorkflow={onOpenNewWorkflow}
                onExportBackup={onExportWorkspaceBackup}
                onImportBackup={onImportWorkspaceBackup}
                onClose={() => setSwitcherOpen(false)}
              />
            )}
          </div>

          <button
            type="button"
            data-testid="active-workflow-harness-badge"
            onClick={onSelectWorkflowSettings}
            title={`Target harness: ${harnessLabel}. Click to edit workflow settings & variables.`}
            className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-mono font-medium rounded border border-blue-200 dark:border-blue-800/80 bg-blue-50/80 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 hover:bg-blue-100/70 dark:hover:bg-blue-950/80 transition-colors whitespace-nowrap shrink-0"
          >
            <Terminal className="w-3 h-3 shrink-0" aria-hidden="true" />
            {harnessLabel}
          </button>

          {/* Local draft / Shared DB status & quick publish */}
          {activeDropHighlight ? (
            <span className="hidden md:inline text-xs font-medium text-blue-700 dark:text-blue-400 whitespace-nowrap">
              {isExternalDrag ? 'Drop to upload publicly and attach' : 'Release to assign globally'}
            </span>
          ) : (
            onPublishActiveWorkflow && (
              <div className="hidden md:flex items-center gap-1.5 shrink-0">
                <span
                  data-testid="editor-workflow-scope-indicator"
                  className={`inline-flex items-center gap-1 text-[11px] font-medium whitespace-nowrap ${
                    isActiveWorkflowPublished
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isActiveWorkflowPublished ? (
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

                {isActiveWorkflowPublished && hasUnpublishedChanges && (
                  <span
                    data-testid="unpublished-changes-indicator"
                    title="Local edits differ from the published workflow in PostgreSQL"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                    Unpublished changes
                  </span>
                )}

                {canContribute ? (
                  <button
                    type="button"
                    data-testid="editor-publish-workflow-btn"
                    disabled={publishing}
                    onClick={async () => {
                      setPublishing(true);
                      try {
                        await onPublishActiveWorkflow();
                      } finally {
                        setPublishing(false);
                      }
                    }}
                    title={
                      isActiveWorkflowPublished && canEditActiveWorkflow
                        ? hasUnpublishedChanges
                          ? 'Push your unpublished local edits to the shared database'
                          : 'Update this workflow in the shared database'
                        : 'Save this workflow to the shared database'
                    }
                    className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium rounded transition-colors disabled:opacity-50 whitespace-nowrap ${
                      isActiveWorkflowPublished && hasUnpublishedChanges && canEditActiveWorkflow
                        ? 'text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 hover:bg-amber-100 dark:hover:bg-amber-950'
                        : 'text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60'
                    }`}
                  >
                    <CloudUpload className="w-3 h-3" aria-hidden="true" />
                    {publishing
                      ? 'Saving...'
                      : isActiveWorkflowPublished && canEditActiveWorkflow
                        ? 'Update DB'
                        : 'Save to DB'}
                  </button>
                ) : (
                  onRequestSignIn && (
                    <button
                      type="button"
                      onClick={onRequestSignIn}
                      title="Sign in with Google to save this workflow to the shared database"
                      className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:underline underline-offset-2 whitespace-nowrap transition-colors"
                    >
                      · Sign in to publish
                    </button>
                  )
                )}
              </div>
            )
          )}
        </div>

        {/* Right actions: Quick Command Palette (⌘K) + New Workflow + Global Scope Overflow/Picker */}
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenCommandPalette && (
            <button
              type="button"
              data-testid="command-palette-trigger"
              onClick={onOpenCommandPalette}
              aria-label={`Open command palette (${modKey})`}
              title={`Command Palette (${modKey})`}
              className="inline-flex items-center gap-1.5 min-h-[32px] px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500" aria-hidden="true" />
              <kbd className="hidden sm:inline font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                {modKey}
              </kbd>
            </button>
          )}

          <button
            type="button"
            data-testid="new-workflow-button"
            onClick={onOpenNewWorkflow}
            title="Create new workflow"
            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden 2xl:inline">New Workflow</span>
            <span className="2xl:hidden">New</span>
          </button>

          {onAssignWorkflowToCollection && onOpenNewCollectionForActive && (
            <div className="relative">
              <button
                type="button"
                data-testid="editor-collections-button"
                aria-expanded={collectionPopoverOpen}
                aria-haspopup="dialog"
                aria-label={
                  activeCollectionCount > 0
                    ? `Workspaces (${activeCollectionCount})`
                    : 'Add workflow to workspace'
                }
                title={
                  activeCollectionCount > 0
                    ? `In ${activeCollectionCount} ${activeCollectionCount === 1 ? 'workspace' : 'workspaces'} — manage workspaces`
                    : 'Add workflow to a workspace'
                }
                onClick={() => {
                  setSwitcherOpen(false);
                  setScopePopoverOpen(false);
                  setCollectionPopoverOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1 min-h-[32px] px-2 sm:px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  activeCollectionCount > 0
                    ? 'text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 hover:bg-blue-100/70 dark:hover:bg-blue-950'
                    : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden 2xl:inline">Workspaces</span>
                {activeCollectionCount > 0 && (
                  <span className="font-mono tabular-nums text-[10.5px]">
                    ({activeCollectionCount})
                  </span>
                )}
              </button>

              {collectionPopoverOpen && (
                <AddToCollectionPopover
                  targetWorkflowIds={[activeWorkflowId]}
                  mode="toggle"
                  collections={workflowCollections}
                  canContribute={canContribute}
                  canEditCollection={canEditCollection}
                  onAssignToCollection={onAssignWorkflowToCollection}
                  onCreateNewCollection={() => onOpenNewCollectionForActive()}
                  onRequestSignIn={onRequestSignIn}
                  onClose={() => setCollectionPopoverOpen(false)}
                  testId="editor-collections-popover"
                  title="Workspaces"
                />
              )}
            </div>
          )}

          <div className="relative" ref={scopePopoverRef}>
            <button
              type="button"
              data-testid="assign-global-button"
              title={globalBreakdownTooltip}
              onClick={() => {
                setSwitcherOpen(false);
                setCollectionPopoverOpen(false);
                setScopePopoverOpen((prev) => !prev);
              }}
              aria-expanded={scopePopoverOpen}
              aria-haspopup="dialog"
              className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Plus className="w-3 h-3" aria-hidden="true" />
              <span>Global</span>
              {totalGlobalCount > 0 && (
                <span className="font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500">
                  ({totalGlobalCount})
                </span>
              )}
            </button>

            {scopePopoverOpen && (
              <div
                role="dialog"
                aria-label="Global workflow scope manager"
                data-testid="global-scope-popover"
                className="absolute right-0 mt-1.5 w-72 max-w-[calc(100vw-1.5rem)] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-xl z-30 overflow-hidden"
              >
                {/* Section 1: Attached Global Scope Items */}
                <div className="p-2.5 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center justify-between gap-2 mb-1.5 px-1">
                    <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      Active Global Scope
                    </span>
                    <span className="font-mono tabular-nums text-[10.5px] text-slate-400 dark:text-slate-500">
                      {totalGlobalCount} attached
                    </span>
                  </div>

                  {totalGlobalCount === 0 ? (
                    <p className="px-1 py-1 text-[11px] text-slate-400 dark:text-slate-500">
                      No global agents, skills, policies, or MCP servers attached.
                    </p>
                  ) : (
                    <ul className="space-y-1 max-h-44 overflow-y-auto">
                      {attachedGlobalItems.map(({ def, kind }) => (
                        <li
                          key={`pop-${kind}-${def.id}`}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-slate-50 dark:bg-slate-800/70 text-xs"
                        >
                          {onInspectDefinition ? (
                            <button
                              type="button"
                              data-testid={`global-popover-inspect-${kind}-${def.id}`}
                              onClick={() => {
                                setScopePopoverOpen(false);
                                onInspectDefinition(def);
                              }}
                              title={`Inspect ${def.name}`}
                              className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-left hover:text-blue-700 dark:hover:text-blue-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                            >
                              {renderItemIcon(kind)}
                              <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                {def.name}
                              </span>
                              <span className="text-[10.5px] text-slate-400 dark:text-slate-500 capitalize shrink-0">
                                {kind}
                              </span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {renderItemIcon(kind)}
                              <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                {def.name}
                              </span>
                              <span className="text-[10.5px] text-slate-400 dark:text-slate-500 capitalize shrink-0">
                                {kind}
                              </span>
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={kind === 'workflow' && def.mandatory}
                            onClick={() => onRemoveGlobal(def.id, kind)}
                            aria-label={def.mandatory && kind === 'workflow' ? `${def.name} is mandatory` : `Remove global ${kind} ${def.name}`}
                            className="p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0 disabled:opacity-40"
                          >
                            <X className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                      {assignedMcpServers.map((server) => {
                        const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
                        return (
                          <li
                            key={`pop-mcp-${server.id}`}
                            className={`flex items-center justify-between gap-2 px-2 py-1.5 rounded text-xs ${
                              !compat.supported
                                ? 'bg-amber-50 dark:bg-amber-950/40'
                                : 'bg-blue-50/60 dark:bg-blue-950/40'
                            }`}
                          >
                            {onEditMcpServer ? (
                              <button
                                type="button"
                                data-testid={`global-popover-inspect-mcp-${server.id}`}
                                onClick={() => {
                                  setScopePopoverOpen(false);
                                  onEditMcpServer(server);
                                }}
                                title={`Inspect MCP server ${server.name}`}
                                className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-left hover:text-blue-700 dark:hover:text-blue-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                              >
                                {!compat.supported ? (
                                  <AlertTriangle
                                    className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Server
                                    className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                  {server.name}
                                </span>
                                <span
                                  className={`font-mono text-[10px] shrink-0 ${
                                    !compat.supported
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-blue-700/80 dark:text-blue-300/80'
                                  }`}
                                >
                                  {!compat.supported ? 'Unsupported' : 'MCP'}
                                </span>
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                {!compat.supported ? (
                                  <AlertTriangle
                                    className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Server
                                    className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                  {server.name}
                                </span>
                                <span
                                  className={`font-mono text-[10px] shrink-0 ${
                                    !compat.supported
                                      ? 'text-amber-700 dark:text-amber-300'
                                      : 'text-blue-700/80 dark:text-blue-300/80'
                                  }`}
                                >
                                  {!compat.supported ? 'Unsupported' : 'MCP'}
                                </span>
                              </span>
                            )}
                            {onToggleWorkflowMcp && (
                              <button
                                type="button"
                                onClick={() => onToggleWorkflowMcp(server.id)}
                                aria-label={`Remove MCP server ${server.name} from workflow`}
                                className="p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </li>
                        );
                      })}
                      {assignedBinaryFiles.map((asset) => (
                        <li
                          key={`pop-file-${asset.id}`}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-emerald-50/70 dark:bg-emerald-950/35 text-xs"
                        >
                          {onEditBinaryFile ? (
                            <button
                              type="button"
                              data-testid={`global-popover-inspect-file-${asset.id}`}
                              onClick={() => {
                                setScopePopoverOpen(false);
                                onEditBinaryFile(asset);
                              }}
                              title={`Inspect file ${asset.name}`}
                              className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-left hover:text-emerald-800 dark:hover:text-emerald-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
                            >
                              <Paperclip
                                className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                {asset.name}
                              </span>
                              <span className="font-mono text-[10px] text-emerald-700/80 dark:text-emerald-300/80 shrink-0">
                                File
                              </span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <Paperclip
                                className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                {asset.name}
                              </span>
                              <span className="font-mono text-[10px] text-emerald-700/80 dark:text-emerald-300/80 shrink-0">
                                File
                              </span>
                            </span>
                          )}
                          {onToggleWorkflowBinaryFile && (
                            <button
                              type="button"
                              onClick={() => onToggleWorkflowBinaryFile(asset.id)}
                              aria-label={`Remove attached file ${asset.name} from workflow`}
                              className="p-0.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded shrink-0"
                            >
                              <X className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          )}
                        </li>
                      ))}
                      {globalSkillLinkedFiles.map((link) => (
                        <li
                          key={`pop-skill-file-${link.skill.id}-${link.binaryFileId}`}
                          className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200/70 dark:border-slate-700/60 text-xs"
                          title={`Linked via skill ${link.skill.name} (${link.relativePath})`}
                        >
                          {link.file && onEditBinaryFile ? (
                            <button
                              type="button"
                              onClick={() => {
                                setScopePopoverOpen(false);
                                onEditBinaryFile(link.file!);
                              }}
                              className="inline-flex items-center gap-1.5 min-w-0 flex-1 text-left hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors"
                            >
                              <Paperclip
                                className="w-3 h-3 text-emerald-700/80 dark:text-emerald-400/80 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                {link.file.name}
                              </span>
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <Paperclip
                                className="w-3 h-3 text-emerald-700/80 dark:text-emerald-400/80 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                {link.file ? link.file.name : `Unavailable (${link.binaryFileId})`}
                              </span>
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[110px] shrink-0">
                            via {link.skill.name}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Section 2: Add Compatible Global Items & MCP Servers */}
                <div className="p-2 max-h-56 overflow-y-auto space-y-2">
                  <div>
                    <div className="px-1.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Add {harnessLabel} items globally
                    </div>
                    {availableToAdd.length === 0 ? (
                      <div className="px-1.5 py-1 text-[11px] text-slate-400 dark:text-slate-500">
                        All compatible definitions attached.
                      </div>
                    ) : (
                      <div className="py-0.5">
                        {availableToAdd.map((def) => (
                          <button
                            key={def.id}
                            type="button"
                            onClick={() => onAssignGlobal(def.id, def.kind)}
                            className="w-full px-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 rounded flex items-center justify-between gap-2 transition-colors"
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              {renderItemIcon(def.kind as 'agent' | 'skill' | 'workflow')}
                              <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                {def.name}
                              </span>
                            </span>
                            <span className="text-[10.5px] text-slate-400 dark:text-slate-500 capitalize shrink-0">
                              {def.kind}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {onToggleWorkflowMcp && (
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="px-1.5 py-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Add MCP servers
                        </span>
                        {onCreateMcpServer && (
                          <button
                            type="button"
                            onClick={() => {
                              setScopePopoverOpen(false);
                              onCreateMcpServer();
                            }}
                            className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            + New
                          </button>
                        )}
                      </div>
                      {unassignedMcpServers.length === 0 ? (
                        <div className="px-1.5 py-1 text-[11px] text-slate-400 dark:text-slate-500">
                          All configured MCP servers assigned.
                        </div>
                      ) : (
                        <div className="py-0.5">
                          {unassignedMcpServers.map((server) => {
                            const evalRes = evaluateMcpServer(server);
                            const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
                            const targets = [
                              evalRes.supportsOpenCode ? 'OC' : null,
                              evalRes.supportsGithub ? 'GH' : null,
                            ]
                              .filter(Boolean)
                              .join('·');
                            return (
                              <button
                                key={server.id}
                                type="button"
                                disabled={!compat.supported}
                                title={
                                  !compat.supported
                                    ? `Missing ${harnessLabel} JSON config`
                                    : undefined
                                }
                                onClick={() => onToggleWorkflowMcp(server.id)}
                                className={`w-full px-2 py-1.5 text-left text-xs rounded flex items-center justify-between gap-2 transition-colors ${
                                  !compat.supported
                                    ? 'opacity-55 cursor-not-allowed'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800'
                                }`}
                              >
                                <span className="inline-flex items-center gap-1.5 min-w-0">
                                  <Server
                                    className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0"
                                    aria-hidden="true"
                                  />
                                  <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                    {server.name}
                                  </span>
                                </span>
                                <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                                  {!compat.supported ? 'No cfg' : targets || 'JSON'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {onToggleWorkflowBinaryFile && (
                    <div className="pt-1.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="px-1.5 py-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Attach files globally
                        </span>
                        {onUploadBinaryFile && (
                          <button
                            type="button"
                            onClick={() => {
                              setScopePopoverOpen(false);
                              onUploadBinaryFile();
                            }}
                            className="text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:underline"
                          >
                            + Upload
                          </button>
                        )}
                      </div>
                      {unassignedBinaryFiles.length === 0 ? (
                        <div className="px-1.5 py-1 text-[11px] text-slate-400 dark:text-slate-500">
                          {binaryFiles.length === 0
                            ? 'No files uploaded yet.'
                            : 'All library files attached.'}
                        </div>
                      ) : (
                        <div className="py-0.5">
                          {unassignedBinaryFiles.map((asset) => (
                            <button
                              key={asset.id}
                              type="button"
                              onClick={() => onToggleWorkflowBinaryFile(asset.id)}
                              className="w-full px-2 py-1.5 text-left text-xs hover:bg-slate-50 dark:hover:bg-slate-800 rounded flex items-center justify-between gap-2 transition-colors"
                            >
                              <span className="inline-flex items-center gap-1.5 min-w-0">
                                <Paperclip
                                  className="w-3 h-3 text-emerald-700 dark:text-emerald-400 shrink-0"
                                  aria-hidden="true"
                                />
                                <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                                  {asset.name}
                                </span>
                              </span>
                              <span className="font-mono text-[10px] text-slate-400 dark:text-slate-500 shrink-0">
                                {formatBinaryFileSize(asset.sizeBytes)}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
