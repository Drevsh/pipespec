import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
} from 'react';
import type { BinaryFileUploadSubmit } from '../components/BinaryFileModal';
import type { ImportCommitMode } from '../components/ImportModal';
import type { CreateWorkflowInput } from '../components/NewWorkflowModal';
import type { WorkflowCollectionInput } from '../components/WorkspaceEditor';
import {
  PIPELINE_PRESETS,
  STARTER_DEFINITIONS,
  type PipelinePreset,
} from '../data/starterLibrary';
import { useEditorShortcuts } from '../hooks/useEditorShortcuts';
import { useTouchDrag, type TouchDragState } from '../hooks/useTouchDrag';
import {
  useCloudWorkspaceSync,
  type CloudSyncStatus,
} from '../hooks/useCloudWorkspaceSync';
import {
  loadInitialHarness,
  loadInitialPanelLayout,
  loadInitialTheme,
  loadLocalCurrentWorkflow,
  useWorkspacePersistence,
} from '../hooks/useWorkspacePersistence';
import type {
  BinaryFileAsset,
  CanvasStation,
  DefinitionKind,
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  PipelineState,
  WorkflowCollection,
  WorkflowConfig,
  WorkflowHarness,
  WorkflowNetworkPolicy,
} from '../types/pipeline';
import {
  buildPipelineStateFromImport,
  mergeImportedDefinitions,
  type ParsedImportBundle,
} from '../utils/bundleImporter';
import {
  buildPaletteCommands,
  type CommandAction,
  type PaletteCommand,
} from '../utils/commandPalette';
import {
  getDefaultExportHarness,
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from '../utils/frontmatterValidator';
import {
  beginHistoryTransaction,
  canRedo,
  canUndo,
  commitHistoryChange,
  createHistoryState,
  endHistoryTransaction,
  getNextRedoLabel,
  getNextUndoLabel,
  redoHistory,
  undoHistory,
  updateHistoryTransaction,
  type HistoryState,
} from '../utils/historyReducer';
import { parseMarkdownDefinition, slugify } from '../utils/markdownParser';
import {
  checkMcpServerHarnessCompatibility,
  mergeMcpServers,
  STARTER_MCP_SERVERS,
  type McpConfigTarget,
} from '../utils/mcpConfig';
import {
  lintPipeline,
  type LintDiagnostic,
  type PipelineLintReport,
} from '../utils/pipelineLinter';
import {
  analyzeStationUpload,
  needsStationFrontmatterReview,
} from '../utils/stationFrontmatter';
import {
  autoLayoutStations,
  generateWorkflowMarkdown,
  snapToGrid,
} from '../utils/workflowGenerator';
import { applyNewWorkflowDefaults } from '../utils/workflowDefaults';
import { applyBulkStationAction, type BulkStationAction } from '../utils/bulkStations';
import { attachDroppedBinaryFiles, uploadDroppedBinaryFiles, type BinaryFileDropTarget } from '../utils/droppedBinaryFiles';
import { deriveBinaryDisplayName, validateBinaryFileUpload } from '../utils/binaryFiles';
import { getInitialStationWidth, getStationWidth } from '../features/canvas/canvasGeometry';
import { normalizePipelineState } from '../utils/workspaceMigrations';
import {
  generateWorkflowRecordId,
  getActiveWorkflowRecord,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
  type SavedWorkflowRecord,
  type WorkspaceCollection,
} from '../utils/workspaceStore';
import { generateWorkflowCollectionId } from '../utils/firestoreSerializer';
import type { PublicCatalogData } from '../utils/catalogApiClient';
import { computeCollectionMembershipUpdate } from '../utils/workflowCollectionFilters';
import { applySharedNetworkPolicy, loadSharedNetworkPolicy, saveSharedNetworkPolicy } from '../utils/networkPolicy';
import { applyMandatoryWorkflowPolicies, getWorkflowPolicyIds } from '../utils/workflowPolicies';
import {
  createInitialEditorUiState,
  editorUiReducer,
  type ActiveModal,
  type EditorUiAction,
  type EditorUiState,
} from './uiReducer';

export interface WorkspaceContextValue {
  // Core domain & UI state
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  exportHarness: ExportHarnessPreset;
  setExportHarness: (harness: ExportHarnessPreset) => void;
  workspace: WorkspaceCollection;
  state: PipelineState;
  exportState: PipelineState;
  sharedNetworkPolicy: WorkflowNetworkPolicy;
  updateSharedNetworkPolicy: (policy: WorkflowNetworkPolicy) => boolean;
  ui: EditorUiState;
  dispatchUi: Dispatch<EditorUiAction>;

  // Derived selectors
  activeWorkflowHarness: WorkflowHarness;
  selectedStation: CanvasStation | null;
  stationUsageCounts: Record<string, number>;
  lintReport: PipelineLintReport;
  generatedMarkdown: string;
  paletteCommands: PaletteCommand[];
  historyCanUndo: boolean;
  historyCanRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;

  // Touch & drag state
  draggingDefinition: MarkdownDefinition | null;
  setDraggingDefinition: (def: MarkdownDefinition | null) => void;
  touchDrag: TouchDragState | null;
  handleStartTouchDrag: (def: MarkdownDefinition, clientX: number, clientY: number) => void;

  // Helpers
  showNotice: (message: string) => void;
  openModal: (modal: Exclude<ActiveModal, null>) => void;
  closeModal: () => void;
  toggleSnapToGrid: () => void;

  // History actions
  handleUndo: () => void;
  handleRedo: () => void;

  // Definitions & MCP actions
  handleUploadFiles: (files: FileList | File[], forcedKind: DefinitionKind) => Promise<void>;
  handleImportCatalogSkills: (definitions: MarkdownDefinition[]) => Promise<{ saved: number; skipped: string[] } | null>;
  handleCommitStationUploads: (definitions: MarkdownDefinition[]) => void;
  handleSaveDefinition: (def: MarkdownDefinition, isNew: boolean) => void;
  handleDeleteDefinition: (defId: string) => void;
  handleSaveMcpServer: (
    server: McpServerConfig,
    isNew: boolean,
    assignToWorkflow: boolean,
  ) => void;
  handleDeleteMcpServer: (serverId: string) => void;
  handleToggleWorkflowMcp: (serverId: string) => void;
  handleUploadBinaryFile: (input: BinaryFileUploadSubmit) => Promise<boolean>;
  handleDropBinaryFiles: (files: File[], target: BinaryFileDropTarget | null) => Promise<void>;
  handleUpdateBinaryFile: (asset: BinaryFileAsset) => Promise<boolean>;
  handleDeleteBinaryFile: (asset: BinaryFileAsset) => Promise<boolean>;
  handleToggleWorkflowBinaryFile: (fileId: string) => void;
  handleAssignBinaryFileToStation: (stationId: string, fileId: string) => void;
  handleRemoveBinaryFileFromStation: (stationId: string, fileId: string) => void;
  handleToggleSelectedStationBinaryFile: (fileId: string) => void;

  // Canvas & graph actions
  handleAddStationToCanvas: (
    def: MarkdownDefinition,
    coords?: { x: number; y: number },
  ) => void;
  handleDropNewStation: (definitionId: string, x: number, y: number) => void;
  handleBeginStationDrag: () => void;
  handleMoveStation: (stationId: string, x: number, y: number) => void;
  handleEndStationDrag: () => void;
  handleUpdateStation: (stationId: string, patch: Partial<CanvasStation>) => void;
  handleDuplicateStation: (stationId: string) => void;
  handleBulkStations: (stationIds: string[], action: BulkStationAction) => void;
  handleDeleteStation: (stationId: string) => void;
  handleAssignToStation: (
    stationId: string,
    defId: string,
    kind: 'agent' | 'skill',
  ) => void;
  handleRemoveFromStation: (
    stationId: string,
    defId: string,
    kind: 'agent' | 'skill',
  ) => void;
  handleToggleSelectedStationDefinition: (def: MarkdownDefinition) => void;
  handleAssignGlobal: (defId: string, kind: DefinitionKind) => void;
  handleRemoveGlobal: (defId: string, kind: DefinitionKind) => void;
  handleToggleGlobalAssignment: (def: MarkdownDefinition) => void;
  handleConnectStations: (sourceId: string, targetId: string) => void;
  handleUpdateEdge: (edgeId: string, patch: Partial<PipelineEdge>) => void;
  handleDeleteEdge: (edgeId: string) => void;
  handleAutoLayout: () => void;
  handleClearCanvas: () => void;

  // Workflow & workspace actions
  handleUpdateWorkflow: (patch: Partial<WorkflowConfig>) => void;
  handleChangeWorkflowHarness: (nextHarness: WorkflowHarness) => void;
  handleCreateNewWorkflow: (input: CreateWorkflowInput) => Promise<void>;
  handleRenameWorkflow: (workflowId: string, title: string, slug: string) => void;
  handleSwitchWorkflow: (workflowId: string) => void;
  handleDuplicateWorkflow: (workflowId: string) => void;
  handleDeleteWorkflow: (workflowId: string) => void;
  handleExportWorkspaceBackup: () => void;
  handleImportWorkspaceBackup: (file: File) => Promise<void>;
  handleLoadPreset: (preset: PipelinePreset, targetHarness?: WorkflowHarness) => void;
  handleCommitImport: (
    bundle: ParsedImportBundle,
    mode: ImportCommitMode,
    targetHarness: WorkflowHarness,
  ) => void;
  handleFocusLintTarget: (diagnostic: LintDiagnostic) => void;
  handleExecuteCommand: (action: CommandAction) => void;

  // Shared public catalog & cloud database actions
  cloudSyncStatus: CloudSyncStatus;
  cloudError: string | null;
  lastSyncedAt: string | null;
  canContribute: boolean;
  workflowCollections: WorkflowCollection[];
  canEditDefinition: (defId: string) => boolean;
  canDeleteDefinition: (defId: string) => boolean;
  canEditMcpServer: (serverId: string) => boolean;
  canDeleteMcpServer: (serverId: string) => boolean;
  canEditBinaryFile: (fileId: string) => boolean;
  canDeleteBinaryFile: (fileId: string) => boolean;
  canEditWorkflow: (workflowId: string) => boolean;
  canDeleteWorkflow: (workflowId: string) => boolean;
  canEditCollection: (collectionId: string) => boolean;
  canDeleteCollection: (collectionId: string) => boolean;
  isWorkflowPublished: (workflowId: string) => boolean;
  handlePublishWorkflow: (workflowId?: string) => Promise<void>;
  handleSaveWorkflowCollection: (input: WorkflowCollectionInput) => Promise<string | null>;
  handleAssignWorkflowsToCollection: (
    collectionId: string,
    workflowIds: string[],
    mode: 'toggle' | 'add',
  ) => Promise<boolean>;
  handleDeleteWorkflowCollection: (collectionId: string) => Promise<void>;
  handleReloadCatalog: () => Promise<void>;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);
let bulkIdCounter = 0;

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [exportHarness, setExportHarness] =
    useState<ExportHarnessPreset>(loadInitialHarness);
  const [sharedNetworkPolicy, setSharedNetworkPolicy] = useState<WorkflowNetworkPolicy>(
    () => loadSharedNetworkPolicy(window.localStorage),
  );
  const initialDraftRef = useRef<SavedWorkflowRecord | null>(null);
  if (!initialDraftRef.current) {
    initialDraftRef.current = loadLocalCurrentWorkflow();
  }
  const [activeWorkflowId, setActiveWorkflowId] = useState<string>(
    () => initialDraftRef.current!.id,
  );
  const [activeUpdatedAt, setActiveUpdatedAt] = useState<string>(
    () => initialDraftRef.current!.updatedAt,
  );
  const [history, setHistory] = useState<HistoryState<PipelineState>>(() =>
    createHistoryState(initialDraftRef.current!.state),
  );
  const state = history.present;
  const dropContextRef = useRef({ workflowId: activeWorkflowId, stations: state.stations });
  dropContextRef.current = { workflowId: activeWorkflowId, stations: state.stations };

  const [ui, dispatchUi] = useReducer(editorUiReducer, undefined, () =>
    createInitialEditorUiState({
      initialStationId: state.stations[0]?.id ?? null,
      initialPanelLayout: loadInitialPanelLayout(),
    }),
  );

  const nudgeCommitTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const activeWorkflowHarness: WorkflowHarness =
    state.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';

  const selectedStation = useMemo(
    () => state.stations.find((s) => s.id === ui.selectedStationId) || null,
    [state.stations, ui.selectedStationId],
  );

  const stationUsageCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const st of state.stations) {
      counts[st.definitionId] = (counts[st.definitionId] || 0) + 1;
    }
    return counts;
  }, [state.stations]);

  const lintReport = useMemo(() => lintPipeline(state), [state]);

  const exportState = useMemo(
    () => applySharedNetworkPolicy(state, sharedNetworkPolicy),
    [state, sharedNetworkPolicy],
  );

  const generatedMarkdown = useMemo(
    () =>
      generateWorkflowMarkdown(exportState, {
        harness: exportHarness,
        resolveVariables: ui.resolveVariables,
      }),
    [exportState, exportHarness, ui.resolveVariables],
  );

  const historyCanUndo = canUndo(history);
  const historyCanRedo = canRedo(history);
  const undoLabel = getNextUndoLabel(history);
  const redoLabel = getNextRedoLabel(history);

  const commitState = useCallback(
    (updater: (prev: PipelineState) => PipelineState, label: string) => {
      setHistory((prev) => {
        const next = updater(prev.present);
        return commitHistoryChange(prev, next, label);
      });
      setActiveUpdatedAt(new Date().toISOString());
    },
    [],
  );

  // Persist ONLY the current working workflow + theme + harness + panel layout locally
  useWorkspacePersistence({
    activeWorkflowId,
    currentState: state,
    theme,
    exportHarness,
    panelLayout: ui.panelLayout,
  });

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const showNotice = useCallback((message: string) => {
    dispatchUi({ type: 'SET_NOTICE', notice: message });
    window.setTimeout(() => {
      dispatchUi({ type: 'CLEAR_NOTICE_IF_MATCH', notice: message });
    }, 3200);
  }, []);

  const updateSharedNetworkPolicy = useCallback((policy: WorkflowNetworkPolicy): boolean => {
    try {
      const saved = saveSharedNetworkPolicy(window.localStorage, policy);
      setSharedNetworkPolicy(saved);
      return true;
    } catch (error) {
      showNotice(error instanceof Error ? `Could not save network policy: ${error.message}` : 'Could not save network policy.');
      return false;
    }
  }, [showNotice]);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      try {
        setSharedNetworkPolicy(loadSharedNetworkPolicy(window.localStorage));
      } catch (error) {
        setSharedNetworkPolicy({ enabled: true, destinations: [] });
        showNotice(error instanceof Error ? `Invalid shared network policy; denying all calls: ${error.message}` : 'Invalid shared network policy; denying all calls.');
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [showNotice]);

  // Hydrate shared public catalog definitions, MCP servers & binary files into the active editor state
  // without discarding the user's current local workflow graph.
  const handleCatalogLoaded = useCallback((catalog: PublicCatalogData) => {
    setHistory((prev) => ({
      ...prev,
      present: {
        ...prev.present,
        definitions: catalog.definitions,
        mcpServers: catalog.mcpServers,
        binaryFiles: catalog.binaryFiles,
      },
    }));
  }, []);

  const {
    cloudSyncStatus,
    cloudError,
    lastSyncedAt,
    canContribute,
    remoteWorkflows,
    workflowCollections,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
    canEditBinaryFile,
    canDeleteBinaryFile,
    canEditWorkflow,
    canDeleteWorkflow,
    canEditCollection,
    canDeleteCollection,
    isWorkflowPublished,
    reloadCatalog: handleReloadCatalog,
    persistDefinition,
    persistDefinitionsBatch,
    persistCatalogSkills,
    removeDefinition,
    persistMcpServer,
    removeMcpServer,
    uploadAndPersistBinaryFile,
    persistBinaryFileMetadata,
    removeBinaryFile,
    persistWorkflow,
    removeWorkflow,
    persistWorkflowCollection,
    removeWorkflowCollection,
  } = useCloudWorkspaceSync({
    onCatalogLoaded: handleCatalogLoaded,
    onNotify: showNotice,
  });

  // Derive workspace view combining the current local workflow + shared published workflows
  const workspace = useMemo<WorkspaceCollection>(() => {
    const currentRecord: SavedWorkflowRecord = {
      id: activeWorkflowId,
      updatedAt: activeUpdatedAt,
      state,
    };
    const otherRemoteRecords = remoteWorkflows
      .filter((rw) => rw.id !== activeWorkflowId)
      .map((rw) => ({
        ...rw,
        state: {
          ...rw.state,
          definitions: state.definitions,
          mcpServers: state.mcpServers || [],
          binaryFiles: state.binaryFiles || [],
        },
      }));
    return {
      version: 2,
      activeWorkflowId,
      definitions: state.definitions,
      mcpServers: state.mcpServers || [],
      binaryFiles: state.binaryFiles || [],
      workflows: [currentRecord, ...otherRemoteRecords],
    };
  }, [activeWorkflowId, activeUpdatedAt, state, remoteWorkflows]);

  const openModal = useCallback((modal: Exclude<ActiveModal, null>) => {
    dispatchUi({ type: 'OPEN_MODAL', modal });
  }, []);

  const closeModal = useCallback(() => {
    dispatchUi({ type: 'CLOSE_MODAL' });
  }, []);

  const toggleSnapToGrid = useCallback(() => {
    const next = !ui.snapToGridEnabled;
    dispatchUi({ type: 'SET_SNAP_TO_GRID', enabled: next });
    showNotice(next ? 'Snap to 24px grid enabled' : 'Snap to grid disabled');
  }, [ui.snapToGridEnabled, showNotice]);

  // History actions
  const handleUndo = useCallback(() => {
    if (nudgeCommitTimerRef.current) {
      window.clearTimeout(nudgeCommitTimerRef.current);
      nudgeCommitTimerRef.current = null;
    }
    setHistory((prev) => {
      const { history: nextHistory, undoneLabel } = undoHistory(prev);
      if (undoneLabel) {
        const restored = nextHistory.present;
        if (
          ui.selectedStationId &&
          !restored.stations.some((s) => s.id === ui.selectedStationId)
        ) {
          dispatchUi({ type: 'SELECT_STATION', stationId: null });
        }
        if (
          ui.selectedEdgeId &&
          !restored.edges.some((e) => e.id === ui.selectedEdgeId)
        ) {
          dispatchUi({ type: 'SELECT_EDGE', edgeId: null });
        }
        showNotice(`Undid: ${undoneLabel}`);
      }
      return nextHistory;
    });
  }, [ui.selectedStationId, ui.selectedEdgeId, showNotice]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      const { history: nextHistory, redoneLabel } = redoHistory(prev);
      if (redoneLabel) {
        const restored = nextHistory.present;
        if (
          ui.selectedStationId &&
          !restored.stations.some((s) => s.id === ui.selectedStationId)
        ) {
          dispatchUi({ type: 'SELECT_STATION', stationId: null });
        }
        if (
          ui.selectedEdgeId &&
          !restored.edges.some((e) => e.id === ui.selectedEdgeId)
        ) {
          dispatchUi({ type: 'SELECT_EDGE', edgeId: null });
        }
        showNotice(`Redid: ${redoneLabel}`);
      }
      return nextHistory;
    });
  }, [ui.selectedStationId, ui.selectedEdgeId, showNotice]);

  // Station & edge actions
  const handleBulkStations = useCallback((stationIds: string[], action: BulkStationAction) => {
    if (action.kind === 'assign') {
      const def = state.definitions.find((item) => item.id === action.definitionId && item.kind === action.definitionKind);
      if (!def || !isDefinitionCompatibleWithHarness(def, activeWorkflowHarness)) {
        showNotice('The selected definition is unavailable or incompatible with this harness.');
        return;
      }
    }
    const chosen = new Set(stationIds);
    const stationCount = state.stations.filter((station) => chosen.has(station.id)).length;
    if (stationCount < 2) return;
    const edgeCount = state.edges.filter((edge) => chosen.has(edge.sourceId) && chosen.has(edge.targetId)).length;
    const existingIds = new Set([...state.stations.map((station) => station.id), ...state.edges.map((edge) => edge.id)]);
    const timestamp = Date.now().toString(36);
    const makeId = (prefix: string) => {
      let id: string;
      do {
        id = `${prefix}-${timestamp}-${++bulkIdCounter}`;
      } while (existingIds.has(id));
      existingIds.add(id);
      return id;
    };
    const stationIdsForCopies = action.kind === 'duplicate' ? Array.from({ length: stationCount }, () => makeId('st')) : [];
    const edgeIdsForCopies = action.kind === 'duplicate' ? Array.from({ length: edgeCount }, () => makeId('edge')) : [];
    const labels: Record<BulkStationAction['kind'], string> = {
      delete: 'Delete stations', duplicate: 'Duplicate stations', assign: 'Assign to stations',
      'align-x': 'Align stations', 'align-y': 'Align stations',
      'distribute-x': 'Distribute stations', 'distribute-y': 'Distribute stations',
    };
    commitState((prev) => {
      let stationIndex = 0;
      let edgeIndex = 0;
      return applyBulkStationAction(prev, stationIds, action, (prefix) =>
        prefix === 'st' ? stationIdsForCopies[stationIndex++] : edgeIdsForCopies[edgeIndex++],
      );
    }, labels[action.kind]);
    if (action.kind === 'delete') dispatchUi({ type: 'CLEAR_SELECTION' });
  }, [state.stations, state.edges, state.definitions, activeWorkflowHarness, commitState, showNotice]);

  const handleDuplicateStation = useCallback(
    (stationId: string) => {
      const original = state.stations.find((s) => s.id === stationId);
      if (!original) return;

      const baseLabel = original.label.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
      const existingLabels = new Set(
        state.stations.map((s) => s.label.trim().toLowerCase()),
      );
      let copyLabel = `${baseLabel} (Copy)`;
      let counter = 2;
      while (existingLabels.has(copyLabel.toLowerCase())) {
        copyLabel = `${baseLabel} (Copy ${counter})`;
        counter += 1;
      }

      const newId = `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const cloned: CanvasStation = {
        ...original,
        id: newId,
        label: copyLabel,
        x: original.x + 32,
        y: original.y + 32,
        agentIds: [...original.agentIds],
        skillIds: [...original.skillIds],
        binaryFileIds: [...(original.binaryFileIds || [])],
      };

      commitState(
        (prev) => ({
          ...prev,
          stations: [...prev.stations, cloned],
        }),
        'Duplicate station',
      );
      dispatchUi({ type: 'SELECT_STATION', stationId: newId });
      showNotice(`Duplicated ${original.label}`);
    },
    [state.stations, commitState, showNotice],
  );

  const handleNudgeStation = useCallback((stationId: string, dx: number, dy: number) => {
    setHistory((prev) => {
      const started = beginHistoryTransaction(prev, 'Move station');
      const nextPresent: PipelineState = {
        ...started.present,
        stations: started.present.stations.map((s) =>
          s.id === stationId ? { ...s, x: s.x + dx, y: s.y + dy } : s,
        ),
      };
      return updateHistoryTransaction(started, nextPresent);
    });

    if (nudgeCommitTimerRef.current) {
      window.clearTimeout(nudgeCommitTimerRef.current);
    }
    nudgeCommitTimerRef.current = window.setTimeout(() => {
      setHistory((prev) => endHistoryTransaction(prev, 'Move station'));
      nudgeCommitTimerRef.current = null;
    }, 450);
  }, []);

  const handleDeleteStation = useCallback(
    (stationId: string) => {
      const target = state.stations.find((s) => s.id === stationId);
      commitState(
        (prev) => ({
          ...prev,
          stations: prev.stations.filter((s) => s.id !== stationId),
          edges: prev.edges.filter(
            (e) => e.sourceId !== stationId && e.targetId !== stationId,
          ),
        }),
        target ? `Delete ${target.label}` : 'Delete station',
      );
      if (ui.selectedStationId === stationId) {
        dispatchUi({ type: 'SELECT_STATION', stationId: null });
      }
      if (target) {
        showNotice(`Removed ${target.label} (Ctrl+Z to undo)`);
      }
    },
    [state.stations, ui.selectedStationId, commitState, showNotice],
  );

  const handleDeleteEdge = useCallback(
    (edgeId: string) => {
      commitState(
        (prev) => ({
          ...prev,
          edges: prev.edges.filter((e) => e.id !== edgeId),
        }),
        'Delete connection',
      );
      if (ui.selectedEdgeId === edgeId) {
        dispatchUi({ type: 'SELECT_EDGE', edgeId: null });
      }
    },
    [ui.selectedEdgeId, commitState],
  );

  // Definition & MCP handlers (signed-in contributors persist to the shared PostgreSQL catalog)
  const handleCommitStationUploads = useCallback(
    (definitions: MarkdownDefinition[]) => {
      if (!canContribute) {
        showNotice('Sign in with Google to upload stations to the shared database.');
        closeModal();
        return;
      }
      if (definitions.length === 0) {
        closeModal();
        return;
      }

      void persistDefinitionsBatch(definitions).then((saved) => {
        if (!saved) return;
        commitState(
          (prev) => ({
            ...prev,
            definitions: [...definitions, ...prev.definitions],
          }),
          definitions.length === 1
            ? `Upload ${definitions[0].name}`
            : `Upload ${definitions.length} stations`,
        );
        closeModal();
        showNotice(
          definitions.length === 1
            ? `Uploaded ${definitions[0].name} to shared database`
            : `Uploaded ${definitions.length} stations to shared database`,
        );
      });
    },
    [canContribute, persistDefinitionsBatch, commitState, closeModal, showNotice],
  );

  const handleImportCatalogSkills = useCallback(async (definitions: MarkdownDefinition[]) => {
    const result = await persistCatalogSkills(definitions);
    if (!result) return null;
    if (result.saved.length > 0) {
      commitState((prev) => {
        const ids = new Set(result.saved.map((definition) => definition.id));
        return { ...prev, definitions: [...result.saved, ...prev.definitions.filter((definition) => !ids.has(definition.id))] };
      }, `Import ${result.saved.length} catalog skills`);
    }
    return { saved: result.saved.length, skipped: result.skipped };
  }, [persistCatalogSkills, commitState]);

  const handleUploadFiles = useCallback(
    async (files: FileList | File[], forcedKind: DefinitionKind) => {
      if (!canContribute) {
        showNotice(
          'Sign in with Google to upload new stations, AI agents, skills, or workflow policies.',
        );
        return;
      }

      const list = Array.from(files);

      if (forcedKind === 'station') {
        const drafts = [];
        for (const file of list) {
          try {
            const text = await file.text();
            if (!text.trim()) continue;
            drafts.push(analyzeStationUpload(file.name, text));
          } catch {
            // skip unreadable file
          }
        }

        if (drafts.length === 0) {
          showNotice('No valid markdown files were found to import.');
          return;
        }

        if (needsStationFrontmatterReview(drafts)) {
          openModal({ type: 'station-upload-review', drafts });
          return;
        }

        const completeStations = drafts.map((draft) =>
          parseMarkdownDefinition(
            draft.filename,
            draft.rawContent,
            'station',
            undefined,
            'station',
          ),
        );

        const saved = await persistDefinitionsBatch(completeStations);
        if (!saved) return;

        commitState(
          (prev) => ({
            ...prev,
            definitions: [...completeStations, ...prev.definitions],
          }),
          completeStations.length === 1
            ? `Upload ${completeStations[0].name}`
            : `Upload ${completeStations.length} stations`,
        );

        showNotice(
          completeStations.length === 1
            ? `Uploaded ${completeStations[0].name} to shared database`
            : `Uploaded ${completeStations.length} stations to shared database`,
        );
        return;
      }

      const imported: MarkdownDefinition[] = [];
      let validationIssueCount = 0;

      for (const file of list) {
        try {
          const text = await file.text();
          if (!text.trim()) continue;
          const parsed = parseMarkdownDefinition(
            file.name,
            text,
            forcedKind,
            undefined,
            forcedKind,
          );
          if (parsed.kind === 'skill' || parsed.kind === 'agent') {
            const report = validateDefinitionFrontmatter(parsed.kind, parsed.content);
            if (report.hasErrors) {
              validationIssueCount += 1;
            }
          }
          imported.push(parsed);
        } catch {
          // skip unreadable file
        }
      }

      if (imported.length === 0) {
        showNotice('No valid markdown files were found to import.');
        return;
      }

      const saved = await persistDefinitionsBatch(imported);
      if (!saved) return;

      commitState(
        (prev) => ({
          ...prev,
          definitions: [...imported, ...prev.definitions],
        }),
        imported.length === 1
          ? `Upload ${imported[0].name}`
          : `Upload ${imported.length} files`,
      );

      const baseMessage =
        imported.length === 1
          ? `Uploaded ${imported[0].name} to shared database`
          : `Uploaded ${imported.length} ${forcedKind} definitions to shared database`;

      showNotice(
        validationIssueCount > 0
          ? `${baseMessage} (${validationIssueCount} with frontmatter validation issues — click Edit to review)`
          : baseMessage,
      );
    },
    [canContribute, persistDefinitionsBatch, commitState, openModal, showNotice],
  );

  const handleSaveDefinition = useCallback(
    (def: MarkdownDefinition, isNew: boolean) => {
      if (!canContribute || (!isNew && !canEditDefinition(def.id))) {
        showNotice(
          !canContribute
            ? 'Sign in with Google to save or edit shared library definitions.'
            : 'Only the original contributor can edit this shared definition.',
        );
        return;
      }

      void persistDefinition(def).then((saved) => {
        if (!saved) return;
        commitState(
          (prev) => {
            const exists = prev.definitions.some((d) => d.id === def.id);
            const definitions = exists
              ? prev.definitions.map((d) => (d.id === def.id ? def : d))
              : [def, ...prev.definitions];
            return applyMandatoryWorkflowPolicies({ ...prev, definitions });
          },
          isNew ? `Add ${def.name}` : `Edit ${def.name}`,
        );
        closeModal();
        showNotice(
          isNew
            ? `Saved ${def.name} to shared database`
            : `Updated ${def.name} in shared database`,
        );
      });
    },
    [canContribute, canEditDefinition, persistDefinition, commitState, closeModal, showNotice],
  );

  const handleDeleteDefinition = useCallback(
    (defId: string) => {
      if (!canDeleteDefinition(defId)) {
        showNotice(
          !canContribute
            ? 'Sign in with Google to delete shared library definitions.'
            : 'Only definitions you uploaded can be deleted from the shared database.',
        );
        return;
      }
      const targetDef = state.definitions.find((d) => d.id === defId);
      void removeDefinition(defId).then((removed) => {
        if (!removed) return;
        commitState(
          (prev) => {
            const remainingStationIds = new Set(
              prev.stations.filter((s) => s.definitionId !== defId).map((s) => s.id),
            );
            return {
              ...prev,
              workflow: {
                ...prev.workflow,
                globalAgentIds: prev.workflow.globalAgentIds.filter((id) => id !== defId),
                globalSkillIds: prev.workflow.globalSkillIds.filter((id) => id !== defId),
                workflowTemplateId:
                  prev.workflow.workflowTemplateId === defId
                    ? null
                    : prev.workflow.workflowTemplateId,
                workflowPolicyIds: getWorkflowPolicyIds(prev.workflow, prev.definitions).filter((id) => id !== defId),
              },
              definitions: prev.definitions.filter((d) => d.id !== defId),
              stations: prev.stations
                .filter((s) => s.definitionId !== defId)
                .map((s) => ({
                  ...s,
                  agentIds: s.agentIds.filter((id) => id !== defId),
                  skillIds: s.skillIds.filter((id) => id !== defId),
                })),
              edges: prev.edges.filter(
                (e) =>
                  remainingStationIds.has(e.sourceId) && remainingStationIds.has(e.targetId),
              ),
            };
          },
          targetDef ? `Delete ${targetDef.name}` : 'Delete definition',
        );
        closeModal();
        showNotice('Deleted definition from shared database');
      });
    },
    [
      canContribute,
      canDeleteDefinition,
      removeDefinition,
      state.definitions,
      commitState,
      closeModal,
      showNotice,
    ],
  );

  const handleSaveMcpServer = useCallback(
    (server: McpServerConfig, isNew: boolean, assignToWorkflow: boolean) => {
      if (!canContribute || (!isNew && !canEditMcpServer(server.id))) {
        showNotice(
          !canContribute
            ? 'Sign in with Google to save or edit shared MCP servers.'
            : 'Only the original contributor can edit this shared MCP server.',
        );
        return;
      }

      void persistMcpServer(server).then((saved) => {
        if (!saved) return;
        commitState(
          (prev) => {
            const currentServers = prev.mcpServers || [];
            const exists = currentServers.some((s) => s.id === server.id);
            const nextServers = exists
              ? currentServers.map((s) => (s.id === server.id ? server : s))
              : [server, ...currentServers];
            const currentAssigned = prev.workflow.mcpServerIds || [];
            const nextAssigned = assignToWorkflow
              ? currentAssigned.includes(server.id)
                ? currentAssigned
                : [...currentAssigned, server.id]
              : currentAssigned.filter((id) => id !== server.id);

            return {
              ...prev,
              mcpServers: nextServers,
              workflow: {
                ...prev.workflow,
                mcpServerIds: nextAssigned,
              },
            };
          },
          isNew ? `Add MCP server ${server.name}` : `Edit MCP server ${server.name}`,
        );
        closeModal();
        showNotice(
          isNew
            ? `Saved MCP server ${server.name} to shared database${assignToWorkflow ? ' and assigned to workflow' : ''}`
            : `Updated MCP server ${server.name} in shared database`,
        );
      });
    },
    [canContribute, canEditMcpServer, persistMcpServer, commitState, closeModal, showNotice],
  );

  const handleDeleteMcpServer = useCallback(
    (serverId: string) => {
      if (!canDeleteMcpServer(serverId)) {
        showNotice(
          !canContribute
            ? 'Sign in with Google to delete shared MCP servers.'
            : 'Only MCP servers you uploaded can be deleted from the shared database.',
        );
        return;
      }
      const target = (state.mcpServers || []).find((s) => s.id === serverId);
      void removeMcpServer(serverId).then((removed) => {
        if (!removed) return;
        commitState(
          (prev) => ({
            ...prev,
            mcpServers: (prev.mcpServers || []).filter((s) => s.id !== serverId),
            workflow: {
              ...prev.workflow,
              mcpServerIds: (prev.workflow.mcpServerIds || []).filter(
                (id) => id !== serverId,
              ),
            },
          }),
          target ? `Delete MCP server ${target.name}` : 'Delete MCP server',
        );
        closeModal();
        if (target) {
          showNotice(`Deleted MCP server ${target.name} from shared database`);
        }
      });
    },
    [
      canContribute,
      canDeleteMcpServer,
      removeMcpServer,
      state.mcpServers,
      commitState,
      closeModal,
      showNotice,
    ],
  );

  const handleToggleWorkflowMcp = useCallback(
    (serverId: string) => {
      const target = (state.mcpServers || []).find((s) => s.id === serverId);
      const currentlyAssigned = (state.workflow.mcpServerIds || []).includes(serverId);
      if (!currentlyAssigned && target) {
        const compat = checkMcpServerHarnessCompatibility(target, activeWorkflowHarness);
        if (!compat.supported) {
          const preferredTab: McpConfigTarget =
            activeWorkflowHarness === 'opencode' ? 'opencode' : 'github';
          showNotice(
            `"${target.name}" has no ${getWorkflowHarnessLabel(activeWorkflowHarness)} MCP JSON config — add it before assigning.`,
          );
          openModal({ type: 'mcp', server: target, initialTab: preferredTab });
          return;
        }
      }
      commitState(
        (prev) => {
          const current = prev.workflow.mcpServerIds || [];
          const next = current.includes(serverId)
            ? current.filter((id) => id !== serverId)
            : [...current, serverId];
          return {
            ...prev,
            workflow: {
              ...prev.workflow,
              mcpServerIds: next,
            },
          };
        },
        currentlyAssigned
          ? `Remove MCP ${target?.name || 'server'}`
          : `Assign MCP ${target?.name || 'server'}`,
      );
      if (target) {
        showNotice(
          currentlyAssigned
            ? `Removed MCP server ${target.name} from workflow`
            : `Assigned MCP server ${target.name} to workflow`,
        );
      }
    },
    [
      state.mcpServers,
      state.workflow.mcpServerIds,
      activeWorkflowHarness,
      commitState,
      openModal,
      showNotice,
    ],
  );

  const handleDropBinaryFiles = useCallback(
    async (files: File[], target: BinaryFileDropTarget | null) => {
      if (!files.length) {
        showNotice('No files were dropped. Drop files rather than folders.');
        return;
      }
      if (!canContribute) {
        showNotice('Sign in with Google to upload files to the public shared library.');
        return;
      }
      for (const file of files) {
        const validation = validateBinaryFileUpload(file);
        if (!validation.valid) {
          showNotice(validation.error);
          return;
        }
      }
      const workflowId = activeWorkflowId;
      showNotice(`Uploading ${files.length} file${files.length === 1 ? '' : 's'} to the public library...`);
      const { uploaded, failed } = await uploadDroppedBinaryFiles(files, (file, onFailure) =>
        uploadAndPersistBinaryFile(
          { file, name: deriveBinaryDisplayName(file.name), description: '', tags: [] },
          onFailure,
        ),
      );
      const sameWorkflow = dropContextRef.current.workflowId === workflowId;
      const targetExists = !target || target.kind === 'workflow' || dropContextRef.current.stations.some((station) => station.id === target.stationId);
      if (uploaded.length) {
        commitState((prev) => attachDroppedBinaryFiles(prev, uploaded, sameWorkflow && targetExists ? target : null), `Upload ${uploaded.length} file${uploaded.length === 1 ? '' : 's'}`);
      }
      const parts: string[] = [];
      if (uploaded.length) parts.push(`Uploaded ${uploaded.length} file${uploaded.length === 1 ? '' : 's'}${!target ? ' to the library' : sameWorkflow && targetExists ? ' and assigned them' : ' to the library; the original target is no longer active'}`);
      if (failed.length) parts.push(`Failed: ${failed.join('; ')}`);
      showNotice(parts.join('. '));
    },
    [activeWorkflowId, canContribute, commitState, showNotice, uploadAndPersistBinaryFile],
  );

  const handleUploadBinaryFile = useCallback(
    async (input: BinaryFileUploadSubmit): Promise<boolean> => {
      if (!canContribute) {
        showNotice('Sign in with Google to upload files to the shared library.');
        return false;
      }
      const created = await uploadAndPersistBinaryFile({
        file: input.file,
        name: input.name,
        description: input.description,
        tags: input.tags,
      });
      if (!created) return false;

      const targetStationId =
        input.assignToSelectedStation && selectedStation ? selectedStation.id : null;

      commitState(
        (prev) => {
          const currentFiles = prev.binaryFiles || [];
          const nextFiles = [
            created,
            ...currentFiles.filter((existing) => existing.id !== created.id),
          ];
          const currentGlobal = prev.workflow.globalBinaryFileIds || [];
          const nextGlobal =
            input.assignToWorkflow && !currentGlobal.includes(created.id)
              ? [...currentGlobal, created.id]
              : currentGlobal;
          const nextStations = targetStationId
            ? prev.stations.map((s) => {
                if (s.id !== targetStationId) return s;
                const existingIds = s.binaryFileIds || [];
                if (existingIds.includes(created.id)) return s;
                return { ...s, binaryFileIds: [...existingIds, created.id] };
              })
            : prev.stations;
          return {
            ...prev,
            binaryFiles: nextFiles,
            workflow: {
              ...prev.workflow,
              globalBinaryFileIds: nextGlobal,
            },
            stations: nextStations,
          };
        },
        `Upload file ${created.name}`,
      );

      const assignments: string[] = [];
      if (input.assignToWorkflow) assignments.push('workflow');
      if (targetStationId && selectedStation) assignments.push(selectedStation.label);
      showNotice(
        assignments.length > 0
          ? `Uploaded ${created.name} and attached to ${assignments.join(' & ')}`
          : `Uploaded ${created.name} to shared files`,
      );
      return true;
    },
    [
      canContribute,
      uploadAndPersistBinaryFile,
      selectedStation,
      commitState,
      showNotice,
    ],
  );

  const handleUpdateBinaryFile = useCallback(
    async (asset: BinaryFileAsset): Promise<boolean> => {
      if (!canContribute || !canEditBinaryFile(asset.id)) {
        showNotice(
          !canContribute
            ? 'Sign in with Google to edit shared file metadata.'
            : 'Only the contributor who uploaded this file can edit it.',
        );
        return false;
      }
      const saved = await persistBinaryFileMetadata(asset);
      if (!saved) return false;

      commitState(
        (prev) => ({
          ...prev,
          binaryFiles: (prev.binaryFiles || []).map((f) =>
            f.id === asset.id ? asset : f,
          ),
        }),
        `Update file ${asset.name}`,
      );
      showNotice(`Updated ${asset.name}`);
      return true;
    },
    [
      canContribute,
      canEditBinaryFile,
      persistBinaryFileMetadata,
      commitState,
      showNotice,
    ],
  );

  const handleDeleteBinaryFile = useCallback(
    async (asset: BinaryFileAsset): Promise<boolean> => {
      if (!canDeleteBinaryFile(asset.id)) {
        showNotice(
          !canContribute
            ? 'Sign in with Google to delete shared files.'
            : 'Only files you uploaded can be deleted from the shared library.',
        );
        return false;
      }
      const removed = await removeBinaryFile(asset);
      if (!removed) return false;

      commitState(
        (prev) => ({
          ...prev,
          binaryFiles: (prev.binaryFiles || []).filter((f) => f.id !== asset.id),
          workflow: {
            ...prev.workflow,
            globalBinaryFileIds: (prev.workflow.globalBinaryFileIds || []).filter(
              (id) => id !== asset.id,
            ),
          },
          stations: prev.stations.map((s) => ({
            ...s,
            binaryFileIds: (s.binaryFileIds || []).filter((id) => id !== asset.id),
          })),
        }),
        `Delete file ${asset.name}`,
      );
      showNotice(`Deleted ${asset.name} from shared library`);
      return true;
    },
    [
      canContribute,
      canDeleteBinaryFile,
      removeBinaryFile,
      commitState,
      showNotice,
    ],
  );

  const handleToggleWorkflowBinaryFile = useCallback(
    (fileId: string) => {
      const target = (state.binaryFiles || []).find((f) => f.id === fileId);
      const currentlyAssigned = (state.workflow.globalBinaryFileIds || []).includes(fileId);
      commitState(
        (prev) => {
          const current = prev.workflow.globalBinaryFileIds || [];
          const next = current.includes(fileId)
            ? current.filter((id) => id !== fileId)
            : [...current, fileId];
          return {
            ...prev,
            workflow: {
              ...prev.workflow,
              globalBinaryFileIds: next,
            },
          };
        },
        currentlyAssigned
          ? `Detach file ${target?.name || 'asset'}`
          : `Attach file ${target?.name || 'asset'}`,
      );
      if (target) {
        showNotice(
          currentlyAssigned
            ? `Detached ${target.name} from workflow`
            : `Attached ${target.name} to whole workflow`,
        );
      }
    },
    [state.binaryFiles, state.workflow.globalBinaryFileIds, commitState, showNotice],
  );

  const handleAssignBinaryFileToStation = useCallback(
    (stationId: string, fileId: string) => {
      const file = (state.binaryFiles || []).find((f) => f.id === fileId);
      const st = state.stations.find((s) => s.id === stationId);
      if (!file || !st) return;
      if ((st.binaryFileIds || []).includes(fileId)) return;
      commitState(
        (prev) => ({
          ...prev,
          stations: prev.stations.map((s) =>
            s.id === stationId
              ? { ...s, binaryFileIds: [...(s.binaryFileIds || []), fileId] }
              : s,
          ),
        }),
        `Attach ${file.name} to ${st.label}`,
      );
      showNotice(`Attached ${file.name} to ${st.label}`);
    },
    [state.binaryFiles, state.stations, commitState, showNotice],
  );

  const handleRemoveBinaryFileFromStation = useCallback(
    (stationId: string, fileId: string) => {
      const file = (state.binaryFiles || []).find((f) => f.id === fileId);
      const st = state.stations.find((s) => s.id === stationId);
      commitState(
        (prev) => ({
          ...prev,
          stations: prev.stations.map((s) =>
            s.id === stationId
              ? {
                  ...s,
                  binaryFileIds: (s.binaryFileIds || []).filter((id) => id !== fileId),
                }
              : s,
          ),
        }),
        `Detach file from station`,
      );
      if (file && st) {
        showNotice(`Detached ${file.name} from ${st.label}`);
      }
    },
    [state.binaryFiles, state.stations, commitState, showNotice],
  );

  const handleToggleSelectedStationBinaryFile = useCallback(
    (fileId: string) => {
      if (!selectedStation) return;
      const isAssigned = (selectedStation.binaryFileIds || []).includes(fileId);
      if (isAssigned) {
        handleRemoveBinaryFileFromStation(selectedStation.id, fileId);
      } else {
        handleAssignBinaryFileToStation(selectedStation.id, fileId);
      }
    },
    [
      selectedStation,
      handleRemoveBinaryFileFromStation,
      handleAssignBinaryFileToStation,
    ],
  );

  const handleAddStationToCanvas = useCallback(
    (def: MarkdownDefinition, coords?: { x: number; y: number }) => {
      const newId = `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const width = getInitialStationWidth(def.name);
      commitState(
        (prev) => {
          const lastStation = prev.stations[prev.stations.length - 1];
          const rawX = coords ? coords.x : lastStation ? lastStation.x + getStationWidth(lastStation) + 100 : 48;
          const rawY = coords ? coords.y : lastStation ? lastStation.y : 120;
          const nextX = ui.snapToGridEnabled ? snapToGrid(rawX) : Math.round(rawX);
          const nextY = ui.snapToGridEnabled ? snapToGrid(rawY) : Math.round(rawY);
          const node: CanvasStation = {
            id: newId,
            definitionId: def.id,
            label: def.name,
            x: nextX,
            y: nextY,
            width,
            agentIds: [],
            skillIds: [],
          };
          return {
            ...prev,
            stations: [...prev.stations, node],
          };
        },
        `Add ${def.name}`,
      );
      dispatchUi({ type: 'SELECT_STATION', stationId: newId });
    },
    [ui.snapToGridEnabled, commitState],
  );

  const handleDropNewStation = useCallback(
    (definitionId: string, x: number, y: number) => {
      const def = state.definitions.find((d) => d.id === definitionId);
      if (def && def.kind === 'station') {
        handleAddStationToCanvas(def, { x, y });
      }
    },
    [state.definitions, handleAddStationToCanvas],
  );

  const handleBeginStationDrag = useCallback(() => {
    setHistory((prev) => beginHistoryTransaction(prev, 'Move station'));
  }, []);

  const handleMoveStation = useCallback((stationId: string, x: number, y: number) => {
    setHistory((prev) => {
      const nextPresent: PipelineState = {
        ...prev.present,
        stations: prev.present.stations.map((s) =>
          s.id === stationId ? { ...s, x, y } : s,
        ),
      };
      return updateHistoryTransaction(prev, nextPresent);
    });
  }, []);

  const handleEndStationDrag = useCallback(() => {
    setHistory((prev) => endHistoryTransaction(prev, 'Move station'));
  }, []);

  const handleUpdateStation = useCallback(
    (stationId: string, patch: Partial<CanvasStation>) => {
      commitState(
        (prev) => {
          const harness: WorkflowHarness =
            prev.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';
          const defMap = new Map(prev.definitions.map((d) => [d.id, d]));
          const safePatch: Partial<CanvasStation> = { ...patch };
          if (safePatch.agentIds) {
            safePatch.agentIds = safePatch.agentIds.filter((id) => {
              const def = defMap.get(id);
              return Boolean(def && isDefinitionCompatibleWithHarness(def, harness));
            });
          }
          if (safePatch.skillIds) {
            safePatch.skillIds = safePatch.skillIds.filter((id) => {
              const def = defMap.get(id);
              return Boolean(def && isDefinitionCompatibleWithHarness(def, harness));
            });
          }
          return {
            ...prev,
            stations: prev.stations.map((s) =>
              s.id === stationId ? { ...s, ...safePatch } : s,
            ),
          };
        },
        'Update station',
      );
    },
    [commitState],
  );

  const handleAssignToStation = useCallback(
    (stationId: string, defId: string, kind: 'agent' | 'skill') => {
      const def = state.definitions.find((d) => d.id === defId);
      const st = state.stations.find((s) => s.id === stationId);
      if (!def) return;
      if (!isDefinitionCompatibleWithHarness(def, activeWorkflowHarness)) {
        showNotice(
          `"${def.name}" does not conform to ${getWorkflowHarnessLabel(activeWorkflowHarness)} and cannot be assigned.`,
        );
        return;
      }
      commitState(
        (prev) => ({
          ...prev,
          stations: prev.stations.map((s) => {
            if (s.id !== stationId) return s;
            if (kind === 'agent') {
              if (s.agentIds.includes(defId)) return s;
              return { ...s, agentIds: [...s.agentIds, defId] };
            }
            if (s.skillIds.includes(defId)) return s;
            return { ...s, skillIds: [...s.skillIds, defId] };
          }),
        }),
        `Assign ${def.name}`,
      );
      if (st) {
        showNotice(`Assigned ${def.name} to ${st.label}`);
      }
    },
    [state.definitions, state.stations, activeWorkflowHarness, commitState, showNotice],
  );

  const handleRemoveFromStation = useCallback(
    (stationId: string, defId: string, kind: 'agent' | 'skill') => {
      commitState(
        (prev) => ({
          ...prev,
          stations: prev.stations.map((s) => {
            if (s.id !== stationId) return s;
            if (kind === 'agent') {
              return { ...s, agentIds: s.agentIds.filter((id) => id !== defId) };
            }
            return { ...s, skillIds: s.skillIds.filter((id) => id !== defId) };
          }),
        }),
        `Remove ${kind} from station`,
      );
    },
    [commitState],
  );

  const handleToggleSelectedStationDefinition = useCallback(
    (def: MarkdownDefinition) => {
      if (!selectedStation) return;
      if (def.kind !== 'agent' && def.kind !== 'skill') return;
      const isAssigned =
        def.kind === 'agent'
          ? selectedStation.agentIds.includes(def.id)
          : selectedStation.skillIds.includes(def.id);
      if (isAssigned) {
        handleRemoveFromStation(selectedStation.id, def.id, def.kind);
        showNotice(`Removed ${def.name} from ${selectedStation.label}`);
      } else {
        handleAssignToStation(selectedStation.id, def.id, def.kind);
      }
    },
    [selectedStation, handleRemoveFromStation, handleAssignToStation, showNotice],
  );

  const handleAssignGlobal = useCallback(
    (defId: string, kind: DefinitionKind) => {
      const def = state.definitions.find((d) => d.id === defId);
      if (!def) return;
      if (
        (kind === 'agent' || kind === 'skill') &&
        !isDefinitionCompatibleWithHarness(def, activeWorkflowHarness)
      ) {
        showNotice(
          `"${def.name}" does not conform to ${getWorkflowHarnessLabel(activeWorkflowHarness)} and cannot be assigned.`,
        );
        return;
      }
      commitState(
        (prev) => {
          if (kind === 'agent') {
            if (prev.workflow.globalAgentIds.includes(defId)) return prev;
            return {
              ...prev,
              workflow: {
                ...prev.workflow,
                globalAgentIds: [...prev.workflow.globalAgentIds, defId],
              },
            };
          }
          if (kind === 'skill') {
            if (prev.workflow.globalSkillIds.includes(defId)) return prev;
            return {
              ...prev,
              workflow: {
                ...prev.workflow,
                globalSkillIds: [...prev.workflow.globalSkillIds, defId],
              },
            };
          }
          if (kind === 'workflow') {
            const ids = getWorkflowPolicyIds(prev.workflow, prev.definitions);
            const workflowPolicyIds = [...new Set([...ids, defId])];
            return {
              ...prev,
              workflow: { ...prev.workflow, workflowPolicyIds, workflowTemplateId: workflowPolicyIds[0] ?? null },
            };
          }
          return prev;
        },
        `Assign global ${kind}`,
      );
      showNotice(`Assigned ${def.name} to whole workflow`);
    },
    [state.definitions, activeWorkflowHarness, commitState, showNotice],
  );

  const handleRemoveGlobal = useCallback(
    (defId: string, kind: DefinitionKind) => {
      if (kind === 'workflow' && state.definitions.some((def) => def.id === defId && def.mandatory)) {
        showNotice('Mandatory policies cannot be removed from a workflow.');
        return;
      }
      commitState(
        (prev) => {
          if (kind === 'agent') {
            return {
              ...prev,
              workflow: {
                ...prev.workflow,
                globalAgentIds: prev.workflow.globalAgentIds.filter((id) => id !== defId),
              },
            };
          }
          if (kind === 'skill') {
            return {
              ...prev,
              workflow: {
                ...prev.workflow,
                globalSkillIds: prev.workflow.globalSkillIds.filter((id) => id !== defId),
              },
            };
          }
          if (kind === 'workflow') {
            const workflowPolicyIds = getWorkflowPolicyIds(prev.workflow, prev.definitions).filter((id) => id !== defId);
            return {
              ...prev,
              workflow: { ...prev.workflow, workflowPolicyIds, workflowTemplateId: workflowPolicyIds[0] ?? null },
            };
          }
          return prev;
        },
        `Remove global ${kind}`,
      );
    },
    [commitState, state.definitions, showNotice],
  );

  const handleToggleGlobalAssignment = useCallback(
    (def: MarkdownDefinition) => {
      if (def.kind === 'agent') {
        if (state.workflow.globalAgentIds.includes(def.id)) {
          handleRemoveGlobal(def.id, 'agent');
        } else {
          handleAssignGlobal(def.id, 'agent');
        }
      } else if (def.kind === 'skill') {
        if (state.workflow.globalSkillIds.includes(def.id)) {
          handleRemoveGlobal(def.id, 'skill');
        } else {
          handleAssignGlobal(def.id, 'skill');
        }
      } else if (def.kind === 'workflow') {
        if (getWorkflowPolicyIds(state.workflow, state.definitions).includes(def.id)) {
          handleRemoveGlobal(def.id, 'workflow');
        } else {
          handleAssignGlobal(def.id, 'workflow');
        }
      }
    },
    [
      state.workflow.globalAgentIds,
      state.workflow.globalSkillIds,
      state.workflow.workflowTemplateId,
      state.workflow.workflowPolicyIds,
      state.definitions,
      handleRemoveGlobal,
      handleAssignGlobal,
    ],
  );

  const handleConnectStations = useCallback(
    (sourceId: string, targetId: string) => {
      if (sourceId === targetId) return;
      const duplicate = state.edges.some(
        (e) => e.sourceId === sourceId && e.targetId === targetId,
      );
      if (duplicate) return;

      const newEdge: PipelineEdge = {
        id: `edge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        sourceId,
        targetId,
      };
      commitState(
        (prev) => ({
          ...prev,
          edges: [...prev.edges, newEdge],
        }),
        'Connect stations',
      );
      dispatchUi({ type: 'SELECT_EDGE', edgeId: newEdge.id });
    },
    [state.edges, commitState],
  );

  const handleUpdateEdge = useCallback(
    (edgeId: string, patch: Partial<PipelineEdge>) => {
      commitState(
        (prev) => ({
          ...prev,
          edges: prev.edges.map((e) => (e.id === edgeId ? { ...e, ...patch } : e)),
        }),
        'Update connection',
      );
    },
    [commitState],
  );

  const handleUpdateWorkflow = useCallback(
    (patch: Partial<WorkflowConfig>) => {
      commitState(
        (prev) => {
          const harness: WorkflowHarness =
            (patch.targetHarness ?? prev.workflow.targetHarness) === 'github-claude'
              ? 'github-claude'
              : 'opencode';
          const defMap = new Map(prev.definitions.map((d) => [d.id, d]));
          const safePatch: Partial<WorkflowConfig> = { ...patch };
          if (safePatch.globalAgentIds) {
            safePatch.globalAgentIds = safePatch.globalAgentIds.filter((id) => {
              const def = defMap.get(id);
              return Boolean(def && isDefinitionCompatibleWithHarness(def, harness));
            });
          }
          if (safePatch.globalSkillIds) {
            safePatch.globalSkillIds = safePatch.globalSkillIds.filter((id) => {
              const def = defMap.get(id);
              return Boolean(def && isDefinitionCompatibleWithHarness(def, harness));
            });
          }
          return {
            ...prev,
            workflow: { ...prev.workflow, ...safePatch },
          };
        },
        'Update workflow',
      );
    },
    [commitState],
  );

  const handleChangeWorkflowHarness = useCallback(
    (nextHarness: WorkflowHarness) => {
      if (nextHarness === activeWorkflowHarness) return;
      let removedCount = 0;

      commitState((prev) => {
        const defMap = new Map(prev.definitions.map((d) => [d.id, d]));
        const keepCompatible = (id: string) => {
          const def = defMap.get(id);
          const ok = Boolean(def && isDefinitionCompatibleWithHarness(def, nextHarness));
          if (!ok) removedCount += 1;
          return ok;
        };

        return {
          ...prev,
          workflow: {
            ...prev.workflow,
            targetHarness: nextHarness,
            globalAgentIds: prev.workflow.globalAgentIds.filter(keepCompatible),
            globalSkillIds: prev.workflow.globalSkillIds.filter(keepCompatible),
          },
          stations: prev.stations.map((s) => ({
            ...s,
            agentIds: s.agentIds.filter(keepCompatible),
            skillIds: s.skillIds.filter(keepCompatible),
          })),
        };
      }, `Switch harness to ${getWorkflowHarnessLabel(nextHarness)}`);

      setExportHarness(getDefaultExportHarness(nextHarness));
      const unsupportedMcpCount = (state.workflow.mcpServerIds || []).filter((id) => {
        const srv = (state.mcpServers || []).find((s) => s.id === id);
        return Boolean(
          srv && !checkMcpServerHarnessCompatibility(srv, nextHarness).supported,
        );
      }).length;

      const notes: string[] = [];
      if (removedCount > 0) {
        notes.push(
          `${removedCount} incompatible assignment${removedCount === 1 ? '' : 's'} removed`,
        );
      }
      if (unsupportedMcpCount > 0) {
        notes.push(
          `${unsupportedMcpCount} assigned MCP ${unsupportedMcpCount === 1 ? 'server lacks' : 'servers lack'} ${getWorkflowHarnessLabel(nextHarness)} config`,
        );
      }

      showNotice(
        notes.length > 0
          ? `Switched workflow to ${getWorkflowHarnessLabel(nextHarness)} (${notes.join('; ')})`
          : `Switched workflow target to ${getWorkflowHarnessLabel(nextHarness)}`,
      );
    },
    [
      activeWorkflowHarness,
      state.workflow.mcpServerIds,
      state.mcpServers,
      commitState,
      showNotice,
    ],
  );

  // Workflow & shared catalog actions (local workspace stores ONLY the current workflow)
  const handlePublishWorkflow = useCallback(
    async (workflowId?: string) => {
      if (!canContribute) {
        showNotice('Sign in with Google to save or publish workflows to the shared database.');
        return;
      }

      const targetId = workflowId || activeWorkflowId;
      const targetRecord =
        targetId === activeWorkflowId
          ? { id: activeWorkflowId, updatedAt: new Date().toISOString(), state }
          : workspace.workflows.find((w) => w.id === targetId);

      if (!targetRecord) return;

      // If this workflow already belongs to another contributor, fork it under a fresh ID owned by the caller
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
      showNotice,
    ],
  );

  const handleSaveWorkflowCollection = useCallback(
    async (input: WorkflowCollectionInput): Promise<string | null> => {
      if (!canContribute) {
        showNotice('Sign in with Google to save workspaces.');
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

      // If the active local draft workflow is included and not yet published, publish it first
      // so teammates downloading this collection receive all workflows in the bundle.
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
      const uniqueExtraAgentIds = Array.from(new Set((input.extraAgentIds || []).filter(Boolean)));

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
        showNotice('Sign in with Google to update workspaces.');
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
            ? 'Sign in with Google to delete workspaces.'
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
      if (input.workspaceId && (!targetWorkspace || !canContribute || !canEditCollection(input.workspaceId))) {
        showNotice('Only the workspace creator can add a new workflow to it. Sign in and try again.');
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
          showNotice('The workflow was published, but could not be added to the workspace. Add it from All workflows after resolving the database error.');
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
      showNotice,
    ],
  );

  const handleDeleteWorkflow = useCallback(
    (workflowId: string) => {
      if (!canDeleteWorkflow(workflowId)) {
        showNotice(
          !canContribute
            ? 'Sign in with Google to delete shared workflows.'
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
      showNotice,
    ],
  );

  const handleExportWorkspaceBackup = useCallback(() => {
    const json = serializeWorkspaceBackup({
      ...workspace,
      workflows: workspace.workflows.map((record) => ({
        ...record,
        state: applyMandatoryWorkflowPolicies(applySharedNetworkPolicy(record.state, sharedNetworkPolicy)),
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
    showNotice(`Exported current workflow backup to JSON`);
  }, [workspace, sharedNetworkPolicy, showNotice]);

  const handleImportPipelineJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (parsed.workflow && Array.isArray(parsed.stations) && Array.isArray(parsed.edges)) {
          const importedHarness: WorkflowHarness =
            parsed.workflow.targetHarness === 'github-claude'
              ? 'github-claude'
              : 'opencode';
          commitState(
            (prev) => applyMandatoryWorkflowPolicies({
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
    [commitState, showNotice],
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
            createHistoryState(applyMandatoryWorkflowPolicies({
              ...active.state,
              definitions: state.definitions,
              mcpServers: state.mcpServers || [],
              binaryFiles: state.binaryFiles || [],
            })),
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
      showNotice,
    ],
  );

  const handleAutoLayout = useCallback(() => {
    commitState(
      (prev) => ({
        ...prev,
        stations: autoLayoutStations(prev.stations, prev.edges),
      }),
      'Auto-layout stations',
    );
  }, [commitState]);

  const handleClearCanvas = useCallback(() => {
    commitState(
      (prev) => ({
        ...prev,
        stations: [],
        edges: [],
      }),
      'Clear canvas',
    );
    dispatchUi({ type: 'CLEAR_SELECTION' });
    showNotice('Cleared stations and connections from canvas (Ctrl+Z to undo)');
  }, [commitState, showNotice]);

  const handleLoadPreset = useCallback(
    (preset: PipelinePreset, targetHarness: WorkflowHarness = activeWorkflowHarness) => {
      const next = preset.build(targetHarness);
      commitState(
        (prev) => ({
          ...next,
          definitions: prev.definitions,
          mcpServers: prev.mcpServers || [],
          binaryFiles: prev.binaryFiles || [],
        }),
        `Load ${preset.name} (${getWorkflowHarnessLabel(targetHarness)})`,
      );
      setExportHarness(getDefaultExportHarness(targetHarness));
      dispatchUi({ type: 'SELECT_STATION', stationId: next.stations[0]?.id ?? null });
      dispatchUi({ type: 'SET_VIEW', view: 'editor' });
      showNotice(`Loaded ${preset.name} for ${getWorkflowHarnessLabel(targetHarness)}`);
    },
    [activeWorkflowHarness, commitState, showNotice],
  );

  const handleCommitImport = useCallback(
    (
      bundle: ParsedImportBundle,
      mode: ImportCommitMode,
      targetHarness: WorkflowHarness,
    ) => {
      if (mode === 'restore-workspace' && bundle.workspaceBackup) {
        const active = getActiveWorkflowRecord(bundle.workspaceBackup);
        setActiveWorkflowId(generateWorkflowRecordId());
        setActiveUpdatedAt(new Date().toISOString());
        setHistory(
          createHistoryState(applyMandatoryWorkflowPolicies({
            ...active.state,
            definitions: state.definitions,
            mcpServers: state.mcpServers || [],
            binaryFiles: state.binaryFiles || [],
          })),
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
            'Sign in with Google to upload imported definitions or MCP servers to the shared library.',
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
        createHistoryState(applyMandatoryWorkflowPolicies({
          ...builtState,
          definitions: canContribute ? builtState.definitions : state.definitions,
          mcpServers: canContribute ? builtState.mcpServers : state.mcpServers,
          binaryFiles: state.binaryFiles || [],
        })),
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
      showNotice,
    ],
  );

  const handleFocusLintTarget = useCallback(
    (diagnostic: LintDiagnostic) => {
      dispatchUi({ type: 'SET_POPOVER', popover: null });

      if (diagnostic.target.kind === 'station') {
        const { stationId } = diagnostic.target;
        dispatchUi({ type: 'SET_VIEW', view: 'editor' });
        dispatchUi({ type: 'SELECT_STATION', stationId });
        dispatchUi({
          type: 'REQUEST_FOCUS',
          focus: { stationId, nonce: Date.now() },
        });
        dispatchUi({ type: 'SET_HIGHLIGHTED_STATION', stationId });
        if (highlightTimerRef.current) {
          window.clearTimeout(highlightTimerRef.current);
        }
        highlightTimerRef.current = window.setTimeout(() => {
          dispatchUi({ type: 'SET_HIGHLIGHTED_STATION', stationId: null });
        }, 1700);
        return;
      }

      if (diagnostic.target.kind === 'edge') {
        const { edgeId } = diagnostic.target;
        dispatchUi({ type: 'SET_VIEW', view: 'editor' });
        dispatchUi({ type: 'SELECT_EDGE', edgeId });
        dispatchUi({
          type: 'REQUEST_FOCUS',
          focus: { edgeId, nonce: Date.now() },
        });
        return;
      }

      if (diagnostic.target.kind === 'definition') {
        const { definitionId } = diagnostic.target;
        const def = state.definitions.find((d) => d.id === definitionId);
        if (def) {
          openModal({ type: 'definition', definition: def, defaultKind: def.kind });
        }
        return;
      }

      if (diagnostic.target.kind === 'mcp') {
        const { serverId, preferredTab } = diagnostic.target;
        const srv = (state.mcpServers || []).find((s) => s.id === serverId);
        if (srv) {
          openModal({ type: 'mcp', server: srv, initialTab: preferredTab });
        }
        return;
      }

      dispatchUi({ type: 'SET_VIEW', view: 'editor' });
      dispatchUi({ type: 'CLEAR_SELECTION' });
      if (typeof window !== 'undefined' && window.innerWidth < 1280) {
        dispatchUi({ type: 'SET_DRAWER', drawer: 'inspector' });
      }
    },
    [state.definitions, state.mcpServers, openModal],
  );

  const paletteCommands = useMemo(
    () =>
      buildPaletteCommands({
        definitions: state.definitions,
        mcpServers: state.mcpServers || [],
        workflowMcpServerIds: state.workflow.mcpServerIds || [],
        targetHarness: activeWorkflowHarness,
        selectedStation,
        workflows: workspace.workflows,
        activeWorkflowId: workspace.activeWorkflowId,
        canUndo: historyCanUndo,
        canRedo: historyCanRedo,
        undoLabel,
        redoLabel,
        leftSidebarOpen: ui.panelLayout.left,
        rightSidebarOpen: ui.panelLayout.right,
        isDark: theme === 'dark',
        snapToGridEnabled: ui.snapToGridEnabled,
      }),
    [
      state.definitions,
      state.mcpServers,
      state.workflow.mcpServerIds,
      activeWorkflowHarness,
      selectedStation,
      workspace.workflows,
      workspace.activeWorkflowId,
      historyCanUndo,
      historyCanRedo,
      undoLabel,
      redoLabel,
      ui.panelLayout.left,
      ui.panelLayout.right,
      theme,
      ui.snapToGridEnabled,
    ],
  );

  const handleExecuteCommand = useCallback(
    (action: CommandAction) => {
      switch (action.type) {
        case 'place-station': {
          const def = state.definitions.find((d) => d.id === action.definitionId);
          if (def && def.kind === 'station') {
            dispatchUi({ type: 'SET_VIEW', view: 'editor' });
            handleAddStationToCanvas(def);
            showNotice(`Placed station: ${def.name}`);
          }
          break;
        }
        case 'toggle-station-def': {
          if (action.assigned) {
            handleRemoveFromStation(action.stationId, action.definitionId, action.kind);
          } else {
            handleAssignToStation(action.stationId, action.definitionId, action.kind);
          }
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          break;
        }
        case 'toggle-workflow-mcp':
          handleToggleWorkflowMcp(action.serverId);
          break;
        case 'create-mcp-server':
          openModal({ type: 'mcp', server: null });
          break;
        case 'switch-workflow':
          handleSwitchWorkflow(action.workflowId);
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          break;
        case 'new-workflow':
          openModal({
            type: 'new-workflow',
            initialHarness: activeWorkflowHarness,
            initialPresetId: 'blank',
          });
          break;
        case 'open-import':
          openModal({ type: 'import' });
          break;
        case 'open-export':
          openModal({ type: 'export' });
          break;
        case 'navigate':
          if (action.view === 'workspaces') {
            dispatchUi({ type: 'SET_WORKSPACE_PAGE', page: { kind: 'list' } });
          } else {
            dispatchUi({ type: 'SET_VIEW', view: action.view });
          }
          break;
        case 'auto-layout':
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          handleAutoLayout();
          break;
        case 'fit-view':
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          dispatchUi({
            type: 'REQUEST_ZOOM',
            command: { kind: 'fit', nonce: Date.now() },
          });
          break;
        case 'undo':
          handleUndo();
          break;
        case 'redo':
          handleRedo();
          break;
        case 'toggle-left-sidebar':
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          dispatchUi({ type: 'TOGGLE_LEFT_SIDEBAR' });
          break;
        case 'toggle-right-sidebar':
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          dispatchUi({ type: 'TOGGLE_RIGHT_SIDEBAR' });
          break;
        case 'toggle-theme':
          toggleTheme();
          break;
        case 'toggle-snap':
          toggleSnapToGrid();
          break;
        case 'create-definition':
          openModal({ type: 'definition', definition: null, defaultKind: action.kind });
          break;
      }
    },
    [
      state.definitions,
      activeWorkflowHarness,
      handleAddStationToCanvas,
      handleRemoveFromStation,
      handleAssignToStation,
      handleToggleWorkflowMcp,
      handleSwitchWorkflow,
      handleAutoLayout,
      handleUndo,
      handleRedo,
      toggleTheme,
      toggleSnapToGrid,
      openModal,
      showNotice,
    ],
  );

  // Touch drag hook
  const closeDrawer = useCallback(() => {
    dispatchUi({ type: 'SET_DRAWER', drawer: null });
  }, []);
  const selectStation = useCallback((stationId: string) => {
    dispatchUi({ type: 'SELECT_STATION', stationId });
  }, []);
  const { draggingDefinition, setDraggingDefinition, touchDrag, handleStartTouchDrag } =
    useTouchDrag({
      onCloseDrawer: closeDrawer,
      onAssignToStation: handleAssignToStation,
      onSelectStation: selectStation,
      onAssignGlobal: handleAssignGlobal,
      onAddStationToCanvas: handleAddStationToCanvas,
    });

  // Global & canvas keyboard shortcuts hook
  useEditorShortcuts({
    activeView: ui.activeView,
    activeModal: ui.activeModal,
    activePopover: ui.activePopover,
    selectedStationId: ui.selectedStationId,
    selectedEdgeId: ui.selectedEdgeId,
    snapToGridEnabled: ui.snapToGridEnabled,
    onToggleCommandPalette: () => dispatchUi({ type: 'TOGGLE_COMMAND_PALETTE' }),
    onUndo: handleUndo,
    onRedo: handleRedo,
    onDuplicateStation: handleDuplicateStation,
    onDeleteEdge: handleDeleteEdge,
    onDeleteStation: handleDeleteStation,
    onNudgeStation: handleNudgeStation,
    onToggleLeftSidebar: () => dispatchUi({ type: 'TOGGLE_LEFT_SIDEBAR' }),
    onToggleRightSidebar: () => dispatchUi({ type: 'TOGGLE_RIGHT_SIDEBAR' }),
    onToggleSnapToGrid: toggleSnapToGrid,
    onZoomCommand: (kind) =>
      dispatchUi({ type: 'REQUEST_ZOOM', command: { kind, nonce: Date.now() } }),
    onToggleShortcuts: () =>
      dispatchUi({ type: 'TOGGLE_POPOVER', popover: 'shortcuts' }),
    onClosePopover: () => dispatchUi({ type: 'SET_POPOVER', popover: null }),
    onClearSelection: () => dispatchUi({ type: 'CLEAR_SELECTION' }),
    onShowNotice: showNotice,
  });

  const value: WorkspaceContextValue = {
    theme,
    toggleTheme,
    exportHarness,
    setExportHarness,
    workspace,
    state,
    exportState,
    sharedNetworkPolicy,
    updateSharedNetworkPolicy,
    ui,
    dispatchUi,
    activeWorkflowHarness,
    selectedStation,
    stationUsageCounts,
    lintReport,
    generatedMarkdown,
    paletteCommands,
    historyCanUndo,
    historyCanRedo,
    undoLabel,
    redoLabel,
    draggingDefinition,
    setDraggingDefinition,
    touchDrag,
    handleStartTouchDrag,
    showNotice,
    openModal,
    closeModal,
    toggleSnapToGrid,
    handleUndo,
    handleRedo,
    handleUploadFiles,
    handleImportCatalogSkills,
    handleCommitStationUploads,
    handleSaveDefinition,
    handleDeleteDefinition,
    handleSaveMcpServer,
    handleDeleteMcpServer,
    handleToggleWorkflowMcp,
    handleUploadBinaryFile,
    handleDropBinaryFiles,
    handleUpdateBinaryFile,
    handleDeleteBinaryFile,
    handleToggleWorkflowBinaryFile,
    handleAssignBinaryFileToStation,
    handleRemoveBinaryFileFromStation,
    handleToggleSelectedStationBinaryFile,
    handleAddStationToCanvas,
    handleDropNewStation,
    handleBeginStationDrag,
    handleMoveStation,
    handleEndStationDrag,
    handleUpdateStation,
    handleDuplicateStation,
    handleBulkStations,
    handleDeleteStation,
    handleAssignToStation,
    handleRemoveFromStation,
    handleToggleSelectedStationDefinition,
    handleAssignGlobal,
    handleRemoveGlobal,
    handleToggleGlobalAssignment,
    handleConnectStations,
    handleUpdateEdge,
    handleDeleteEdge,
    handleAutoLayout,
    handleClearCanvas,
    handleUpdateWorkflow,
    handleChangeWorkflowHarness,
    handleCreateNewWorkflow,
    handleRenameWorkflow,
    handleSwitchWorkflow,
    handleDuplicateWorkflow,
    handleDeleteWorkflow,
    handleExportWorkspaceBackup,
    handleImportWorkspaceBackup,
    handleLoadPreset,
    handleCommitImport,
    handleFocusLintTarget,
    handleExecuteCommand,
    cloudSyncStatus,
    cloudError,
    lastSyncedAt,
    canContribute,
    workflowCollections,
    canEditDefinition,
    canDeleteDefinition,
    canEditMcpServer,
    canDeleteMcpServer,
    canEditBinaryFile,
    canDeleteBinaryFile,
    canEditWorkflow,
    canDeleteWorkflow,
    canEditCollection,
    canDeleteCollection,
    isWorkflowPublished,
    handlePublishWorkflow,
    handleSaveWorkflowCollection,
    handleAssignWorkflowsToCollection,
    handleDeleteWorkflowCollection,
    handleReloadCatalog,
  };

  return (
    <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
  );
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside a WorkspaceProvider');
  }
  return ctx;
}
