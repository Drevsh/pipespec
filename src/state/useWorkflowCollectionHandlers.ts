import { useCallback, type Dispatch, type SetStateAction } from 'react';
import type { ImportCommitMode } from '../components/ImportModal';
import type { CreateWorkflowInput } from '../components/NewWorkflowModal';
import type { WorkflowCollectionInput } from '../components/WorkspaceEditor';
import { createInitialPipelineState, PIPELINE_PRESETS } from '../data/starterLibrary';
import type { PublicCatalogData } from '../utils/catalogApiClient';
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
  buildPipelineStateFromImport,
  mergeImportedDefinitions,
  type ParsedImportBundle,
} from '../utils/bundleImporter';
import { generateWorkflowCollectionId } from '../utils/catalogSerializer';
import {
  getDefaultExportHarness,
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';
import { createHistoryState, type HistoryState } from '../utils/historyReducer';
import { slugify } from '../utils/markdownParser';
import { mergeMcpServers } from '../utils/mcpConfig';
import { applySharedNetworkPolicy } from '../utils/networkPolicy';
import { computeCollectionMembershipUpdate } from '../utils/workflowCollectionFilters';
import { applyNewWorkflowDefaults } from '../utils/workflowDefaults';
import { applyMandatoryWorkflowPolicies } from '../utils/workflowPolicies';
import { normalizePipelineState } from '../utils/workspaceMigrations';
import { normalizeCanvasAnnotations } from '../utils/canvasAnnotations';
import {
  generateWorkflowRecordId,
  getActiveWorkflowRecord,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
  type SavedWorkflowRecord,
  type WorkspaceCollection,
} from '../utils/workspaceStore';
import type { EditorUiAction } from './uiReducer';

export interface UseWorkflowCollectionHandlersDeps {
  state: PipelineState;
  historyPast: PipelineState[];
  workspace: WorkspaceCollection;
  activeWorkflowId: string;
  setActiveWorkflowId: (id: string) => void;
  setActiveUpdatedAt: (iso: string) => void;
  setHistory: Dispatch<SetStateAction<HistoryState<PipelineState>>>;
  setExportHarness: (harness: ExportHarnessPreset) => void;
  dispatchUi: Dispatch<EditorUiAction>;
  sharedNetworkPolicy: WorkflowNetworkPolicy;
  remoteWorkflows: SavedWorkflowRecord[];
  workflowCollections: WorkflowCollection[];
  canContribute: boolean;
  canEditWorkflow: (workflowId: string) => boolean;
  canDeleteWorkflow: (workflowId: string) => boolean;
  canEditCollection: (collectionId: string) => boolean;
  canDeleteCollection: (collectionId: string) => boolean;
  isWorkflowPublished: (workflowId: string) => boolean;
  fetchFreshCatalog: () => Promise<PublicCatalogData | null>;
  persistWorkflow: (record: SavedWorkflowRecord) => Promise<boolean>;
  removeWorkflow: (workflowId: string) => Promise<boolean>;
  persistWorkflowCollection: (collection: WorkflowCollection) => Promise<boolean>;
  removeWorkflowCollection: (collectionId: string) => Promise<boolean>;
  persistDefinitionsBatch: (defs: MarkdownDefinition[]) => Promise<boolean>;
  persistMcpServer: (server: McpServerConfig) => Promise<boolean>;
  commitState: (updater: (prev: PipelineState) => PipelineState, label: string) => void;
  closeModal: () => void;
  showNotice: (message: string) => void;
}

export function useWorkflowCollectionHandlers(deps: UseWorkflowCollectionHandlersDeps) {
  const {
    state,
    historyPast,
    workspace,
    activeWorkflowId,
    setActiveWorkflowId,
    setActiveUpdatedAt,
    setHistory,
    setExportHarness,
    dispatchUi,
    sharedNetworkPolicy,
    remoteWorkflows,
    workflowCollections,
    canContribute,
    canEditWorkflow,
    canDeleteWorkflow,
    canEditCollection,
    canDeleteCollection,
    isWorkflowPublished,
    fetchFreshCatalog,
    persistWorkflow,
    removeWorkflow,
    persistWorkflowCollection,
    removeWorkflowCollection,
    persistDefinitionsBatch,
    persistMcpServer,
    commitState,
    closeModal,
    showNotice,
  } = deps;

  const handlePublishWorkflow = useCallback(
    async (workflowId?: string) => {
      if (!canContribute) {
        showNotice('Sign in as admin to save or publish workflows to the shared database.');
        return;
      }

      const targetId = workflowId || activeWorkflowId;
      const targetRecord =
        targetId === activeWorkflowId
          ? { id: activeWorkflowId, updatedAt: new Date().toISOString(), state }
          : workspace.workflows.find((w) => w.id === targetId);

      if (!targetRecord) return;

      const needsFork =
        isWorkflowPublished(targetRecord.id) && !canEditWorkflow(targetRecord.id);
      const recordToSave: SavedWorkflowRecord = needsFork
        ? {
            ...targetRecord,
            id: generateWorkflowRecordId(),
            updatedAt: new Date().toISOString(),
          }
        : {
            ...targetRecord,
            updatedAt: new Date().toISOString(),
          };

      const saved = await persistWorkflow(recordToSave);
      if (!saved) return;

      if (targetId === activeWorkflowId && recordToSave.id !== activeWorkflowId) {
        setActiveWorkflowId(recordToSave.id);
      }
      setActiveUpdatedAt(recordToSave.updatedAt);
      showNotice(
        needsFork
          ? `Published copy of "${recordToSave.state.workflow.title}" to shared database`
          : `Saved "${recordToSave.state.workflow.title}" to shared database`,
      );
    },
    [
      canContribute,
      activeWorkflowId,
      state,
      workspace.workflows,
      isWorkflowPublished,
      canEditWorkflow,
      persistWorkflow,
      setActiveWorkflowId,
      setActiveUpdatedAt,
      showNotice,
    ],
  );

  const handleSaveWorkflowCollection = useCallback(
    async (input: WorkflowCollectionInput): Promise<string | null> => {
      if (!canContribute) {
        showNotice('Sign in as admin to save workspaces.');
        return null;
      }

      const cleanName = input.name.trim();
      if (!cleanName) {
        showNotice('Workspace name is required.');
        return null;
      }

      const uniqueWorkflowIds = Array.from(new Set(input.workflowIds.filter(Boolean)));

      if (input.id && !canEditCollection(input.id)) {
        showNotice('Only the creator of this workspace can edit it.');
        return null;
      }

      const resolvedWorkflowIds = [...uniqueWorkflowIds];
      if (
        resolvedWorkflowIds.includes(activeWorkflowId) &&
        !isWorkflowPublished(activeWorkflowId)
      ) {
        const draftRecord: SavedWorkflowRecord = {
          id: activeWorkflowId,
          updatedAt: new Date().toISOString(),
          state,
        };
        const publishedDraft = await persistWorkflow(draftRecord);
        if (!publishedDraft) return null;
        setActiveUpdatedAt(draftRecord.updatedAt);
      }

      const uniqueExtraMcpIds = Array.from(
        new Set((input.extraMcpServerIds || []).filter(Boolean)),
      );
      const uniqueExtraSkillIds = Array.from(
        new Set((input.extraSkillIds || []).filter(Boolean)),
      );
      const uniqueExtraAgentIds = Array.from(
        new Set((input.extraAgentIds || []).filter(Boolean)),
      );

      const nowIso = new Date().toISOString();
      const collectionRecord: WorkflowCollection = {
        id: input.id || generateWorkflowCollectionId(),
        name: cleanName,
        slug: slugify(cleanName),
        description: input.description.trim(),
        workflowIds: resolvedWorkflowIds,
        extraMcpServerIds: uniqueExtraMcpIds,
        extraSkillIds: uniqueExtraSkillIds,
        extraAgentIds: uniqueExtraAgentIds,
        fileIds: Array.from(new Set((input.fileIds || []).filter(Boolean))),
        preferredHarness: input.preferredHarness,
        updatedAt: nowIso,
      };

      const saved = await persistWorkflowCollection(collectionRecord);
      if (!saved) return null;

      showNotice(
        input.id
          ? `Updated workspace "${cleanName}"`
          : `Saved workspace "${cleanName}" (${resolvedWorkflowIds.length} ${resolvedWorkflowIds.length === 1 ? 'workflow' : 'workflows'})`,
      );
      return collectionRecord.id;
    },
    [
      canContribute,
      canEditCollection,
      activeWorkflowId,
      isWorkflowPublished,
      state,
      persistWorkflow,
      persistWorkflowCollection,
      setActiveUpdatedAt,
      showNotice,
    ],
  );

  const handleAssignWorkflowsToCollection = useCallback(
    async (
      collectionId: string,
      workflowIds: string[],
      mode: 'toggle' | 'add',
    ): Promise<boolean> => {
      if (!canContribute) {
        showNotice('Sign in as admin to update workspaces.');
        return false;
      }
      const targetCollection = workflowCollections.find((c) => c.id === collectionId);
      if (!targetCollection) {
        showNotice('Workspace not found.');
        return false;
      }
      if (!canEditCollection(collectionId)) {
        showNotice('Only the creator of this workspace can edit it.');
        return false;
      }

      const update = computeCollectionMembershipUpdate(
        targetCollection.workflowIds,
        workflowIds,
        mode,
      );

      if (!update.changed) {
        showNotice(`Already included in "${targetCollection.name}"`);
        return true;
      }

      const saved = await handleSaveWorkflowCollection({
        id: targetCollection.id,
        name: targetCollection.name,
        description: targetCollection.description,
        workflowIds: update.nextWorkflowIds,
        extraMcpServerIds: targetCollection.extraMcpServerIds || [],
        extraSkillIds: targetCollection.extraSkillIds || [],
        extraAgentIds: targetCollection.extraAgentIds || [],
        fileIds: targetCollection.fileIds || [],
        preferredHarness: targetCollection.preferredHarness,
      });

      if (saved) {
        if (update.addedCount > 0) {
          showNotice(
            update.addedCount === 1
              ? `Added workflow to "${targetCollection.name}"`
              : `Added ${update.addedCount} workflows to "${targetCollection.name}"`,
          );
        } else if (update.removedCount > 0) {
          showNotice(
            update.removedCount === 1
              ? `Removed workflow from "${targetCollection.name}"`
              : `Removed ${update.removedCount} workflows from "${targetCollection.name}"`,
          );
        }
      }

      return Boolean(saved);
    },
    [
      canContribute,
      workflowCollections,
      canEditCollection,
      handleSaveWorkflowCollection,
      showNotice,
    ],
  );

  const handleDeleteWorkflowCollection = useCallback(
    async (collectionId: string): Promise<void> => {
      if (!canDeleteCollection(collectionId)) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to delete workspaces.'
            : 'Only workspaces you created can be deleted.',
        );
        return;
      }
      const target = workflowCollections.find((c) => c.id === collectionId);
      const removed = await removeWorkflowCollection(collectionId);
      if (removed && target) {
        showNotice(`Deleted workspace "${target.name}"`);
      }
    },
    [canContribute, canDeleteCollection, workflowCollections, removeWorkflowCollection, showNotice],
  );

  const handleCreateNewWorkflow = useCallback(
    async (input: CreateWorkflowInput) => {
      const targetWorkspace = input.workspaceId
        ? workflowCollections.find((item) => item.id === input.workspaceId)
        : undefined;
      if (
        input.workspaceId &&
        (!targetWorkspace || !canContribute || !canEditCollection(input.workspaceId))
      ) {
        showNotice(
          'Only the workspace creator can add a new workflow to it. Sign in and try again.',
        );
        return;
      }
      const label = getWorkflowHarnessLabel(input.targetHarness);
      const effectiveSlug = slugify(input.slug || input.title);
      const sharedDefs = state.definitions;
      const sharedMcp = state.mcpServers || [];
      const sharedBinaryFiles = state.binaryFiles || [];
      let nextState: PipelineState;

      const sourceRecord = input.sourceWorkflowId
        ? workspace.workflows.find((w) => w.id === input.sourceWorkflowId)
        : undefined;

      if (sourceRecord) {
        const cloned: PipelineState = JSON.parse(JSON.stringify(sourceRecord.state));
        const defById = new Map(sharedDefs.map((d) => [d.id, d]));
        const keepCompatible = (defId: string) => {
          const def = defById.get(defId);
          if (!def) return false;
          if (def.kind !== 'agent' && def.kind !== 'skill') return true;
          return isDefinitionCompatibleWithHarness(def, input.targetHarness);
        };

        nextState = {
          ...cloned,
          workflow: {
            ...cloned.workflow,
            title: input.title,
            slug: effectiveSlug,
            description: input.description || cloned.workflow.description,
            targetHarness: input.targetHarness,
            globalAgentIds: cloned.workflow.globalAgentIds.filter(keepCompatible),
            globalSkillIds: cloned.workflow.globalSkillIds.filter(keepCompatible),
          },
          definitions: sharedDefs,
          mcpServers: sharedMcp,
          binaryFiles: sharedBinaryFiles,
          stations: cloned.stations.map((s) => ({
            ...s,
            agentIds: s.agentIds.filter(keepCompatible),
            skillIds: s.skillIds.filter(keepCompatible),
          })),
        };
      } else if (input.presetId === 'blank') {
        nextState = {
          workflow: {
            title: input.title,
            slug: effectiveSlug,
            description:
              input.description ||
              `Modular ${label} multi-agent workflow built with PipeSpec.`,
            executionNotes: '',
            targetHarness: input.targetHarness,
            globalAgentIds: [],
            globalSkillIds: [],
            globalBinaryFileIds: [],
            mcpServerIds: [],
            workflowTemplateId: null,
            inlineDefinitions: false,
            variables: [],
          },
          definitions: sharedDefs,
          mcpServers: sharedMcp,
          binaryFiles: sharedBinaryFiles,
          stations: [],
          edges: [],
        };
      } else {
        const preset =
          PIPELINE_PRESETS.find((p) => p.id === input.presetId) || PIPELINE_PRESETS[0];
        const built = preset.build(input.targetHarness);
        nextState = {
          ...built,
          workflow: {
            ...built.workflow,
            title: input.title,
            slug: effectiveSlug,
            description: input.description || built.workflow.description,
            targetHarness: input.targetHarness,
          },
          definitions: sharedDefs,
          mcpServers: sharedMcp,
          binaryFiles: sharedBinaryFiles,
        };
      }

      if (!sourceRecord) {
        const result = applyNewWorkflowDefaults(nextState);
        if ('error' in result) {
          showNotice(result.error);
          return;
        }
        nextState = result.state;
      }
      nextState = applyMandatoryWorkflowPolicies(nextState);

      const newId = generateWorkflowRecordId();
      const nowIso = new Date().toISOString();
      if (targetWorkspace) {
        const published = await persistWorkflow({ id: newId, updatedAt: nowIso, state: nextState });
        if (!published) return;
        const added = await persistWorkflowCollection({
          ...targetWorkspace,
          workflowIds: [...new Set([...targetWorkspace.workflowIds, newId])],
          updatedAt: nowIso,
        });
        if (!added) {
          showNotice(
            'The workflow was published, but could not be added to the workspace. Add it from All workflows after resolving the database error.',
          );
          return;
        }
      }
      setActiveWorkflowId(newId);
      setActiveUpdatedAt(nowIso);
      setHistory(createHistoryState(nextState));
      setExportHarness(getDefaultExportHarness(input.targetHarness));
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: nextState.stations[0]?.id ?? null,
      });
      closeModal();
      dispatchUi({ type: 'SET_VIEW', view: 'editor' });
      showNotice(
        sourceRecord
          ? `Opened new local workflow "${input.title}" from ${sourceRecord.state.workflow.title}`
          : `Opened new ${label} workflow: ${input.title}`,
      );
    },
    [
      workspace.workflows,
      state.definitions,
      state.mcpServers,
      state.binaryFiles,
      workflowCollections,
      canContribute,
      canEditCollection,
      persistWorkflow,
      persistWorkflowCollection,
      setActiveWorkflowId,
      setActiveUpdatedAt,
      setHistory,
      setExportHarness,
      dispatchUi,
      closeModal,
      showNotice,
    ],
  );

  const handleRenameWorkflow = useCallback(
    (workflowId: string, nextTitle: string, nextSlug: string) => {
      const cleanTitle = nextTitle.trim() || 'Untitled AI Pipeline';
      const cleanSlug = slugify(nextSlug.trim() || cleanTitle);

      if (workflowId === activeWorkflowId) {
        commitState(
          (prev) => ({
            ...prev,
            workflow: {
              ...prev.workflow,
              title: cleanTitle,
              slug: cleanSlug,
            },
          }),
          `Rename workflow to ${cleanTitle}`,
        );
        if (isWorkflowPublished(workflowId) && canEditWorkflow(workflowId)) {
          void persistWorkflow({
            id: workflowId,
            updatedAt: new Date().toISOString(),
            state: {
              ...state,
              workflow: { ...state.workflow, title: cleanTitle, slug: cleanSlug },
            },
          });
        }
        showNotice(`Updated workflow "${cleanTitle}" (${cleanSlug})`);
        return;
      }

      if (!canEditWorkflow(workflowId)) {
        showNotice('Only the contributor who published this workflow can rename it.');
        return;
      }

      const target = workspace.workflows.find((w) => w.id === workflowId);
      if (!target) return;
      void persistWorkflow({
        ...target,
        updatedAt: new Date().toISOString(),
        state: {
          ...target.state,
          workflow: {
            ...target.state.workflow,
            title: cleanTitle,
            slug: cleanSlug,
          },
        },
      }).then((saved) => {
        if (saved) {
          showNotice(`Updated shared workflow "${cleanTitle}" (${cleanSlug})`);
        }
      });
    },
    [
      activeWorkflowId,
      state,
      workspace.workflows,
      isWorkflowPublished,
      canEditWorkflow,
      persistWorkflow,
      commitState,
      showNotice,
    ],
  );

  const handleSwitchWorkflow = useCallback(
    (workflowId: string) => {
      if (workflowId === activeWorkflowId) return;
      const targetRecord = workspace.workflows.find((w) => w.id === workflowId);
      if (!targetRecord) return;
      setActiveWorkflowId(targetRecord.id);
      setActiveUpdatedAt(targetRecord.updatedAt);
      setHistory(
        createHistoryState({
          ...targetRecord.state,
          definitions: state.definitions,
          mcpServers: state.mcpServers || [],
          binaryFiles: state.binaryFiles || [],
        }),
      );
      setExportHarness(
        getDefaultExportHarness(targetRecord.state.workflow.targetHarness || 'opencode'),
      );
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: targetRecord.state.stations[0]?.id ?? null,
      });
      showNotice(`Loaded ${targetRecord.state.workflow.title || 'Untitled AI Pipeline'} into editor`);
    },
    [
      activeWorkflowId,
      workspace.workflows,
      state.definitions,
      state.mcpServers,
      state.binaryFiles,
      setActiveWorkflowId,
      setActiveUpdatedAt,
      setHistory,
      setExportHarness,
      dispatchUi,
      showNotice,
    ],
  );

  const handleDuplicateWorkflow = useCallback(
    (workflowId: string) => {
      const source = workspace.workflows.find((w) => w.id === workflowId);
      if (!source) return;
      const baseTitle = source.state.workflow.title.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
      const clonedState: PipelineState = {
        workflow: {
          ...JSON.parse(JSON.stringify(source.state.workflow)),
          title: `${baseTitle} (Copy)`,
          slug: `${source.state.workflow.slug}-copy`,
        },
        definitions: state.definitions,
        mcpServers: state.mcpServers || [],
        binaryFiles: state.binaryFiles || [],
        stations: JSON.parse(JSON.stringify(source.state.stations)),
        edges: JSON.parse(JSON.stringify(source.state.edges)),
        canvasAnnotations: JSON.parse(JSON.stringify(source.state.canvasAnnotations || {
          phaseFrames: [],
          stickyNotes: [],
        })),
      };
      const newId = generateWorkflowRecordId();
      setActiveWorkflowId(newId);
      setActiveUpdatedAt(new Date().toISOString());
      setHistory(createHistoryState(applyMandatoryWorkflowPolicies(clonedState)));
      setExportHarness(
        getDefaultExportHarness(clonedState.workflow.targetHarness || 'opencode'),
      );
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: clonedState.stations[0]?.id ?? null,
      });
      showNotice(`Opened local copy: ${clonedState.workflow.title}`);
    },
    [
      workspace.workflows,
      state.definitions,
      state.mcpServers,
      state.binaryFiles,
      setActiveWorkflowId,
      setActiveUpdatedAt,
      setHistory,
      setExportHarness,
      dispatchUi,
      showNotice,
    ],
  );

  const handleDeleteWorkflow = useCallback(
    (workflowId: string) => {
      if (!canDeleteWorkflow(workflowId)) {
        showNotice(
          !canContribute
            ? 'Sign in as admin to delete shared workflows.'
            : 'Only workflows you published can be deleted from the shared database.',
        );
        return;
      }
      const target = workspace.workflows.find((w) => w.id === workflowId);
      void removeWorkflow(workflowId).then((removed) => {
        if (!removed) return;
        if (activeWorkflowId === workflowId) {
          const fallback = remoteWorkflows.find((w) => w.id !== workflowId);
          if (fallback) {
            setActiveWorkflowId(fallback.id);
            setActiveUpdatedAt(fallback.updatedAt);
            setHistory(
              createHistoryState({
                ...fallback.state,
                definitions: state.definitions,
                mcpServers: state.mcpServers || [],
                binaryFiles: state.binaryFiles || [],
              }),
            );
          } else {
            setActiveWorkflowId(generateWorkflowRecordId());
          }
        }
        if (target) {
          showNotice(`Deleted shared workflow "${target.state.workflow.title}"`);
        }
      });
    },
    [
      canContribute,
      canDeleteWorkflow,
      removeWorkflow,
      activeWorkflowId,
      workspace.workflows,
      remoteWorkflows,
      state.definitions,
      state.mcpServers,
      state.binaryFiles,
      setActiveWorkflowId,
      setActiveUpdatedAt,
      setHistory,
      showNotice,
    ],
  );

  const handleExportWorkspaceBackup = useCallback(() => {
    const json = serializeWorkspaceBackup({
      ...workspace,
      workflows: workspace.workflows.map((record) => ({
        ...record,
        state: applyMandatoryWorkflowPolicies(
          applySharedNetworkPolicy(record.state, sharedNetworkPolicy),
        ),
      })),
    });
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pipespec-workspace-backup.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice('Exported current workflow backup to JSON');
  }, [workspace, sharedNetworkPolicy, showNotice]);

  const handleImportPipelineJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed.workflow && Array.isArray(parsed.stations) && Array.isArray(parsed.edges)) {
          const importedHarness: WorkflowHarness =
            parsed.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';
          commitState(
            (prev) =>
              applyMandatoryWorkflowPolicies({
                ...prev,
                workflow: {
                  ...prev.workflow,
                  ...parsed.workflow,
                  workflowPolicyIds: Array.isArray(parsed.workflow.workflowPolicyIds)
                    ? parsed.workflow.workflowPolicyIds
                    : undefined,
                  targetHarness: importedHarness,
                },
                stations: parsed.stations,
                edges: parsed.edges,
                canvasAnnotations: normalizeCanvasAnnotations(
                  parsed.canvasAnnotations,
                  parsed.stations,
                ),
              }),
            `Import ${file.name}`,
          );
          setExportHarness(getDefaultExportHarness(importedHarness));
          dispatchUi({
            type: 'SELECT_STATION',
            stationId: parsed.stations[0]?.id ?? null,
          });
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          showNotice(`Loaded workflow from ${file.name} into local editor`);
        } else {
          showNotice('Invalid pipeline.json structure.');
        }
      } catch {
        showNotice('Could not parse JSON file.');
      }
    },
    [commitState, dispatchUi, setExportHarness, showNotice],
  );

  const handleImportWorkspaceBackup = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsedBackup = parseWorkspaceBackup(text);
        if ('workspace' in parsedBackup) {
          const active = getActiveWorkflowRecord(parsedBackup.workspace);
          setActiveWorkflowId(generateWorkflowRecordId());
          setActiveUpdatedAt(new Date().toISOString());
          setHistory(
            createHistoryState(
              applyMandatoryWorkflowPolicies({
                ...active.state,
                definitions: state.definitions,
                mcpServers: state.mcpServers || [],
                binaryFiles: state.binaryFiles || [],
              }),
            ),
          );
          setExportHarness(
            getDefaultExportHarness(active.state.workflow.targetHarness || 'opencode'),
          );
          dispatchUi({
            type: 'SELECT_STATION',
            stationId: active.state.stations[0]?.id ?? null,
          });
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          showNotice(`Loaded "${active.state.workflow.title}" from ${file.name}`);
          return;
        }
        await handleImportPipelineJson(file);
      } catch {
        showNotice('Could not read workspace backup file.');
      }
    },
    [
      state.definitions,
      state.mcpServers,
      state.binaryFiles,
      handleImportPipelineJson,
      setActiveWorkflowId,
      setActiveUpdatedAt,
      setHistory,
      setExportHarness,
      dispatchUi,
      showNotice,
    ],
  );

  const handleCommitImport = useCallback(
    (bundle: ParsedImportBundle, mode: ImportCommitMode, targetHarness: WorkflowHarness) => {
      if (mode === 'restore-workspace' && bundle.workspaceBackup) {
        const active = getActiveWorkflowRecord(bundle.workspaceBackup);
        setActiveWorkflowId(generateWorkflowRecordId());
        setActiveUpdatedAt(new Date().toISOString());
        setHistory(
          createHistoryState(
            applyMandatoryWorkflowPolicies({
              ...active.state,
              definitions: state.definitions,
              mcpServers: state.mcpServers || [],
              binaryFiles: state.binaryFiles || [],
            }),
          ),
        );
        setExportHarness(
          getDefaultExportHarness(active.state.workflow.targetHarness || 'opencode'),
        );
        dispatchUi({
          type: 'SELECT_STATION',
          stationId: active.state.stations[0]?.id ?? null,
        });
        dispatchUi({ type: 'SET_VIEW', view: 'editor' });
        showNotice(`Loaded "${active.state.workflow.title}" from ${bundle.sourceLabel}`);
        return;
      }

      if (mode === 'merge-library') {
        if (!canContribute) {
          showNotice(
            'Sign in as admin to upload imported definitions or MCP servers to the shared library.',
          );
          return;
        }
        const incomingMcp = bundle.mcpServers || [];
        void (async () => {
          if (bundle.definitions.length > 0) {
            const ok = await persistDefinitionsBatch(bundle.definitions);
            if (!ok) return;
          }
          for (const srv of incomingMcp) {
            const ok = await persistMcpServer(srv);
            if (!ok) return;
          }
          commitState(
            (prev) => {
              const nextDefs = mergeImportedDefinitions(prev.definitions, bundle.definitions);
              const nextMcp = mergeMcpServers(prev.mcpServers || [], incomingMcp);
              const importedMcpIds = incomingMcp
                .map(
                  (inc) =>
                    nextMcp.find(
                      (s) => s.id === inc.id || s.key.toLowerCase() === inc.key.toLowerCase(),
                    )?.id,
                )
                .filter((id): id is string => Boolean(id));
              const mergedAssignedIds = Array.from(
                new Set([...(prev.workflow.mcpServerIds || []), ...importedMcpIds]),
              );
              return {
                ...prev,
                definitions: nextDefs,
                mcpServers: nextMcp,
                workflow: {
                  ...prev.workflow,
                  mcpServerIds: mergedAssignedIds,
                },
              };
            },
            `Upload ${bundle.definitions.length + incomingMcp.length} item(s)`,
          );
          const parts = [
            bundle.definitions.length > 0 ? `${bundle.definitions.length} definition(s)` : null,
            incomingMcp.length > 0 ? `${incomingMcp.length} MCP server(s)` : null,
          ].filter(Boolean);
          showNotice(`Uploaded ${parts.join(' and ')} to shared database`);
        })();
        return;
      }

      const builtState = normalizePipelineState(
        buildPipelineStateFromImport(
          bundle,
          state.definitions,
          targetHarness,
          state.mcpServers || [],
        ),
      );
      const newId = generateWorkflowRecordId();
      setActiveWorkflowId(newId);
      setActiveUpdatedAt(new Date().toISOString());
      setHistory(
        createHistoryState(
          applyMandatoryWorkflowPolicies({
            ...builtState,
            definitions: canContribute ? builtState.definitions : state.definitions,
            mcpServers: canContribute ? builtState.mcpServers : state.mcpServers,
            binaryFiles: state.binaryFiles || [],
          }),
        ),
      );
      setExportHarness(getDefaultExportHarness(targetHarness));
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: builtState.stations[0]?.id ?? null,
      });
      dispatchUi({ type: 'SET_VIEW', view: 'editor' });
      showNotice(
        `Loaded "${builtState.workflow.title}" into local editor (${builtState.stations.length} stations)`,
      );
    },
    [
      canContribute,
      persistDefinitionsBatch,
      persistMcpServer,
      state.definitions,
      state.mcpServers,
      state.binaryFiles,
      commitState,
      setActiveWorkflowId,
      setActiveUpdatedAt,
      setHistory,
      setExportHarness,
      dispatchUi,
      showNotice,
    ],
  );

  const handleDiscardAndReloadWorkflow = useCallback(async () => {
    const freshCatalog = await fetchFreshCatalog();
    const definitions = freshCatalog ? freshCatalog.definitions : state.definitions;
    const mcpServers = freshCatalog ? freshCatalog.mcpServers : state.mcpServers || [];
    const binaryFiles = freshCatalog ? freshCatalog.binaryFiles : state.binaryFiles || [];

    if (isWorkflowPublished(activeWorkflowId)) {
      const freshRemote =
        freshCatalog?.workflows.find((w) => w.id === activeWorkflowId) ??
        remoteWorkflows.find((w) => w.id === activeWorkflowId);
      if (!freshRemote) {
        showNotice('This workflow no longer exists in the shared database; kept current draft.');
        return;
      }
      const nextState = applyMandatoryWorkflowPolicies({
        ...freshRemote.state,
        definitions,
        mcpServers,
        binaryFiles,
      });
      setActiveUpdatedAt(freshRemote.updatedAt);
      setHistory(createHistoryState(nextState));
      setExportHarness(
        getDefaultExportHarness(nextState.workflow.targetHarness || 'opencode'),
      );
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: nextState.stations[0]?.id ?? null,
      });
      showNotice(
        `Discarded local changes and reloaded "${nextState.workflow.title || 'Untitled AI Pipeline'}"`,
      );
      return;
    }

    const baseDraft =
      historyPast.length > 0
        ? historyPast[0]
        : activeWorkflowId === 'wf-default'
          ? createInitialPipelineState()
          : state;
    const nextState = applyMandatoryWorkflowPolicies({
      workflow: JSON.parse(JSON.stringify(baseDraft.workflow)),
      stations: JSON.parse(JSON.stringify(baseDraft.stations)),
      edges: JSON.parse(JSON.stringify(baseDraft.edges)),
      canvasAnnotations: JSON.parse(JSON.stringify(baseDraft.canvasAnnotations || {
        phaseFrames: [],
        stickyNotes: [],
      })),
      definitions,
      mcpServers,
      binaryFiles,
    });
    setActiveUpdatedAt(new Date().toISOString());
    setHistory(createHistoryState(nextState));
    setExportHarness(
      getDefaultExportHarness(nextState.workflow.targetHarness || 'opencode'),
    );
    dispatchUi({
      type: 'SELECT_STATION',
      stationId: nextState.stations[0]?.id ?? null,
    });
    showNotice(
      `Reloaded "${nextState.workflow.title || 'Untitled AI Pipeline'}"`,
    );
  }, [
    fetchFreshCatalog,
    state,
    historyPast,
    activeWorkflowId,
    isWorkflowPublished,
    remoteWorkflows,
    setActiveUpdatedAt,
    setHistory,
    setExportHarness,
    dispatchUi,
    showNotice,
  ]);

  return {
    handlePublishWorkflow,
    handleDiscardAndReloadWorkflow,
    handleSaveWorkflowCollection,
    handleAssignWorkflowsToCollection,
    handleDeleteWorkflowCollection,
    handleCreateNewWorkflow,
    handleRenameWorkflow,
    handleSwitchWorkflow,
    handleDuplicateWorkflow,
    handleDeleteWorkflow,
    handleExportWorkspaceBackup,
    handleImportWorkspaceBackup,
    handleCommitImport,
  };
}
