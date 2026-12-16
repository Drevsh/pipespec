import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  CloudUpload,
  Globe,
  HardDrive,
  Layers,
  RotateCcw,
  Search,
  Terminal,
} from 'lucide-react';
import type {
  BinaryFileAsset,
  DefinitionKind,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowCollection,
  WorkflowHarness,
} from '../types/pipeline';
import { hasNativeFileDrag, readLibraryFileDrag } from '../utils/droppedBinaryFiles';
import {
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';
import type { SavedWorkflowRecord } from '../utils/workspaceStore';
import { AddToCollectionPopover } from './AddToCollectionPopover';
import { WorkspaceSwitcherPopover } from './WorkspaceSwitcherPopover';

export type WorkflowSettingsFocusSection = 'metadata' | 'global';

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
  hasLocalChanges?: boolean;
  canEditActiveWorkflow?: boolean;
  onPublishActiveWorkflow?: () => Promise<void>;
  onDiscardAndReloadWorkflow?: () => Promise<void>;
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
  onToggleWorkflowBinaryFile?: (fileId: string) => void;
  onDropBinaryFiles?: (files: File[]) => void;
  onSelectWorkflowSettings: (section?: WorkflowSettingsFocusSection) => void;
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
  hasLocalChanges = false,
  canEditActiveWorkflow = false,
  onPublishActiveWorkflow,
  onDiscardAndReloadWorkflow,
  onRequestSignIn,
  workflowCollections = [],
  canEditCollection,
  onAssignWorkflowToCollection,
  onOpenNewCollectionForActive,
  draggingDefinition = null,
  isTouchDropTarget = false,
  onDragEndDefinition,
  onAssignGlobal,
  onToggleWorkflowBinaryFile,
  onDropBinaryFiles,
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
  const [collectionPopoverOpen, setCollectionPopoverOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [reloading, setReloading] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);

  const memberCollections = workflowCollections.filter((col) =>
    col.workflowIds.includes(activeWorkflowId),
  );
  const activeCollectionCount = memberCollections.length;

  useEffect(() => {
    if (!confirmDiscardOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !reloading) {
        setConfirmDiscardOpen(false);
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [confirmDiscardOpen, reloading]);

  const executeDiscardAndReload = async () => {
    if (!onDiscardAndReloadWorkflow || reloading) return;
    setReloading(true);
    try {
      await onDiscardAndReloadWorkflow();
    } finally {
      setReloading(false);
      setConfirmDiscardOpen(false);
    }
  };

  const handleRequestReload = () => {
    setSwitcherOpen(false);
    setCollectionPopoverOpen(false);
    if (hasLocalChanges) {
      setConfirmDiscardOpen(true);
    } else {
      void executeDiscardAndReload();
    }
  };

  const defMap = new Map(definitions.map((d) => [d.id, d]));
  const globalAgents = globalAgentIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const globalSkills = globalSkillIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const workflowPolicies = workflowPolicyIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const mcpMap = new Map(mcpServers.map((s) => [s.id, s]));
  const assignedMcpServers = workflowMcpServerIds
    .map((id) => mcpMap.get(id))
    .filter((s): s is McpServerConfig => Boolean(s));
  const binaryMap = new Map(binaryFiles.map((f) => [f.id, f]));
  const assignedBinaryFiles = globalBinaryFileIds
    .map((id) => binaryMap.get(id))
    .filter((f): f is BinaryFileAsset => Boolean(f));

  const totalGlobalCount =
    globalAgents.length +
    globalSkills.length +
    workflowPolicies.length +
    assignedMcpServers.length +
    assignedBinaryFiles.length;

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
      ? `Workflow-wide scope: ${globalBreakdownParts.join(' · ')} — click to open in Inspector`
      : 'Open workflow-wide attachments in Inspector (or drop items here)';

  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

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
    return (
      types.includes('application/x-pipespec-def') ||
      types.includes('application/x-pipespec-file') ||
      types.includes('text/plain') ||
      hasNativeFileDrag(e.dataTransfer)
    );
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

  const activeDropHighlight = isDragOver || isTouchDropTarget;
  const modKey =
    typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent)
      ? '⌘K'
      : 'Ctrl+K';

  const workspaceMembershipTitle =
    activeCollectionCount > 0
      ? `In ${memberCollections.map((c) => c.name).join(', ')} — manage workspace membership`
      : 'Assign this workflow to a Workspace bundle';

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
        {/* Left: Workflow Switcher + Harness + Local/Shared DB status */}
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <div className="relative min-w-[120px] max-w-full sm:max-w-[240px] lg:max-w-[280px]">
            <button
              type="button"
              data-testid="workspace-switcher-button"
              aria-expanded={switcherOpen}
              aria-haspopup="dialog"
              onClick={() => {
                setCollectionPopoverOpen(false);
                setSwitcherOpen((prev) => !prev);
              }}
              className="flex items-center gap-1.5 px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 max-w-full"
              title="Switch, create, reload, duplicate, or back up workflows"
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
                hasLocalChanges={hasLocalChanges}
                reloading={reloading}
                onSelectWorkflow={onSwitchWorkflow}
                onDuplicateWorkflow={onDuplicateWorkflow}
                onDeleteWorkflow={onDeleteWorkflow}
                onOpenNewWorkflow={onOpenNewWorkflow}
                onReloadCurrentWorkflow={onDiscardAndReloadWorkflow ? handleRequestReload : undefined}
                onExportBackup={onExportWorkspaceBackup}
                onImportBackup={onImportWorkspaceBackup}
                onClose={() => setSwitcherOpen(false)}
              />
            )}
          </div>

          <button
            type="button"
            data-testid="active-workflow-harness-badge"
            onClick={() => onSelectWorkflowSettings('metadata')}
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
              <div className="hidden lg:flex items-center gap-1.5 shrink-0">
                {isActiveWorkflowPublished && hasUnpublishedChanges ? (
                  <span
                    data-testid="unpublished-changes-indicator"
                    title="Shared DB workflow — local edits differ from PostgreSQL"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400 whitespace-nowrap"
                  >
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                    Unpublished
                  </span>
                ) : (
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
                      title="Sign in as admin to save this workflow to the shared database"
                      className="hidden 2xl:inline text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-400 hover:underline underline-offset-2 whitespace-nowrap transition-colors"
                    >
                      · Sign in to publish
                    </button>
                  )
                )}
              </div>
            )
          )}
        </div>

        {/* Right actions: Command Palette (⌘K) + Contextual Discard (only when dirty) + Workspaces + Global Scope jump */}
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

          {onDiscardAndReloadWorkflow && hasLocalChanges && (
            <button
              type="button"
              data-testid="editor-discard-reload-workflow-btn"
              disabled={reloading}
              onClick={handleRequestReload}
              aria-label="Discard changes and reload current workflow"
              title={
                isActiveWorkflowPublished
                  ? 'Discard local changes and reload this workflow from PostgreSQL'
                  : 'Discard local changes and reload this workflow'
              }
              className="inline-flex items-center gap-1 min-h-[32px] px-2 sm:px-2.5 py-1 text-xs font-medium rounded-md border text-amber-800 dark:text-amber-200 bg-amber-50/80 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 hover:bg-amber-100/80 dark:hover:bg-amber-950/70 transition-colors whitespace-nowrap disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 shrink-0 ${reloading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">{reloading ? 'Reloading...' : 'Discard'}</span>
            </button>
          )}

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
                    : 'Assign workflow to a workspace'
                }
                title={workspaceMembershipTitle}
                onClick={() => {
                  setSwitcherOpen(false);
                  setCollectionPopoverOpen((prev) => !prev);
                }}
                className={`inline-flex items-center gap-1 min-h-[32px] px-2 sm:px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                  activeCollectionCount > 0
                    ? 'text-blue-700 dark:text-blue-300 bg-blue-50/70 dark:bg-blue-950/40 border-blue-200 dark:border-blue-800 hover:bg-blue-100/70 dark:hover:bg-blue-950'
                    : 'text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden xl:inline truncate max-w-[120px]">
                  {activeCollectionCount === 1
                    ? memberCollections[0].name
                    : 'Workspaces'}
                </span>
                {activeCollectionCount > 1 && (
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

          {/* Unified Global Scope trigger — opens Workflow → Global Attachments in Inspector */}
          <button
            type="button"
            data-testid="assign-global-button"
            title={globalBreakdownTooltip}
            onClick={() => {
              setSwitcherOpen(false);
              setCollectionPopoverOpen(false);
              onSelectWorkflowSettings('global');
            }}
            className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700 rounded-md transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Globe className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Global</span>
            {totalGlobalCount > 0 && (
              <span className="font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
                ({totalGlobalCount})
              </span>
            )}
          </button>
        </div>
      </div>

      {confirmDiscardOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="discard-reload-workflow-title"
          data-testid="discard-reload-workflow-dialog"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4"
          onClick={() => {
            if (!reloading) setConfirmDiscardOpen(false);
          }}
        >
          <div
            className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1.5">
              <h2
                id="discard-reload-workflow-title"
                className="text-sm font-semibold text-slate-900 dark:text-slate-100"
              >
                Discard changes and reload workflow?
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {isActiveWorkflowPublished
                  ? `Local edits to "${workflowTitle || 'Untitled AI Pipeline'}" will be discarded and the latest saved version will be reloaded from PostgreSQL.`
                  : `Local edits to "${workflowTitle || 'Untitled AI Pipeline'}" will be discarded and the draft will revert to its initial state.`}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={reloading}
                onClick={() => setConfirmDiscardOpen(false)}
                className="px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                data-testid="confirm-discard-reload-workflow-btn"
                disabled={reloading}
                onClick={() => void executeDiscardAndReload()}
                className="px-3 py-1.5 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
              >
                {reloading ? 'Reloading...' : 'Discard & reload'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
