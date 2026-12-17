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
import type { CatalogFileUpload } from '../features/skillCatalog/skillFiles';
import type { BinaryFileUploadSubmit } from '../components/BinaryFileModal';
import type { ImportCommitMode } from '../components/ImportModal';
import type { CreateWorkflowInput } from '../components/NewWorkflowModal';
import type { WorkflowCollectionInput } from '../components/WorkspaceEditor';
import type { PipelinePreset } from '../data/starterLibrary';
import { useEditorShortcuts } from '../hooks/useEditorShortcuts';
import { useTouchDrag, type TouchDragState } from '../hooks/useTouchDrag';
import {
  useCloudWorkspaceSync,
  type CloudSyncStatus,
} from '../hooks/useCloudWorkspaceSync';
import {
  clearStoredLayoutAndHarness,
  loadInitialHarness,
  loadInitialPanelLayout,
  loadLocalCurrentWorkflow,
  useWorkspacePersistence,
} from '../hooks/useWorkspacePersistence';
import {
  clearStoredUserPreferences,
  cloneDefaultPreferences,
  loadUserPreferences,
  nextThemeModeFromToggle,
  resolveTheme,
  saveUserPreferences,
  type CanvasDefaultPreferences,
  type ThemeMode,
  type UserPreferences,
} from '../utils/userPreferences';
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
import type { ParsedImportBundle } from '../utils/bundleImporter';
import {
  buildPaletteCommands,
  type CommandAction,
  type PaletteCommand,
} from '../utils/commandPalette';
import {
  canRedo,
  canUndo,
  commitHistoryChange,
  createHistoryState,
  getNextRedoLabel,
  getNextUndoLabel,
  type HistoryState,
} from '../utils/historyReducer';
import {
  lintPipeline,
  type LintDiagnostic,
  type PipelineLintReport,
} from '../utils/pipelineLinter';
import { generateWorkflowMarkdown } from '../utils/workflowGenerator';
import type { BulkStationAction } from '../utils/bulkStations';
import type { BinaryFileDropTarget } from '../utils/droppedBinaryFiles';
import type { SavedWorkflowRecord, WorkspaceCollection } from '../utils/workspaceStore';
import type { PublicCatalogData } from '../utils/catalogApiClient';
import {
  applySharedNetworkPolicy,
  loadSharedNetworkPolicy,
  saveSharedNetworkPolicy,
} from '../utils/networkPolicy';
import { hasWorkflowUnpublishedChanges } from '../utils/workflowDirtyState';
import {
  copyText,
  downloadDiagramPng,
  downloadTextFile,
  generateDiagramSvg,
  generateMermaidFlowchart,
  slugifyDiagramName,
  type DiagramExportOptions,
} from '../utils/diagramExporter';
import {
  isTabEditableKind,
  type EditableDefinitionKind,
  type OpenEditorTab,
} from '../features/definitionEditors/editorTabs';
import {
  createInitialEditorUiState,
  editorUiReducer,
  type ActiveModal,
  type EditorUiAction,
  type EditorUiState,
} from './uiReducer';
import { useCanvasHandlers } from './useCanvasHandlers';
import { useLibraryHandlers } from './useLibraryHandlers';
import { useWorkflowCollectionHandlers } from './useWorkflowCollectionHandlers';

export interface UiChromeContextValue {
  theme: 'light' | 'dark';
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  userPreferences: UserPreferences;
  updateUserPreferences: (patch: {
    themeMode?: ThemeMode;
    defaultTargetHarness?: WorkflowHarness;
    canvasDefaults?: Partial<CanvasDefaultPreferences>;
  }) => void;
  resetLocalPreferences: () => void;
  exportHarness: ExportHarnessPreset;
  setExportHarness: (harness: ExportHarnessPreset) => void;
  ui: EditorUiState;
  dispatchUi: Dispatch<EditorUiAction>;
  draggingDefinition: MarkdownDefinition | null;
  setDraggingDefinition: (def: MarkdownDefinition | null) => void;
  touchDrag: TouchDragState | null;
  handleStartTouchDrag: (def: MarkdownDefinition, clientX: number, clientY: number) => void;
  showNotice: (message: string) => void;
  openModal: (modal: Exclude<ActiveModal, null>) => void;
  closeModal: () => void;
  openDefinitionEditor: (
    definition: MarkdownDefinition | null,
    kind: EditableDefinitionKind,
    options?: { initialMarkdownView?: 'source' | 'preview' },
  ) => void;
  activateEditorTab: (tabId: string | null) => void;
  closeEditorTab: (tabId: string) => void;
  updateEditorTab: (
    tabId: string,
    patch: Partial<Pick<OpenEditorTab, 'title' | 'isDirty'>>,
  ) => void;
  syncSavedEditorTab: (
    tabId: string,
    definition: Pick<MarkdownDefinition, 'id' | 'name'>,
  ) => void;
  toggleSnapToGrid: () => void;
}

export interface CatalogContextValue {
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
  skillUploadError: string | null;
  clearSkillUploadError: () => void;
  handleReloadCatalog: () => Promise<void>;
}

export interface EditorGraphContextValue {
  workspace: WorkspaceCollection;
  state: PipelineState;
  exportState: PipelineState;
  sharedNetworkPolicy: WorkflowNetworkPolicy;
  updateSharedNetworkPolicy: (policy: WorkflowNetworkPolicy) => boolean;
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
  hasUnpublishedChanges: boolean;
}

export interface WorkspaceContextValue
  extends UiChromeContextValue,
    CatalogContextValue,
    EditorGraphContextValue {
  // History actions
  handleUndo: () => void;
  handleRedo: () => void;

  // Definitions & MCP actions
  handleUploadFiles: (files: FileList | File[], forcedKind: DefinitionKind) => Promise<void>;
  handleImportCatalogSkills: (
    definitions: MarkdownDefinition[],
    files: CatalogFileUpload[],
  ) => Promise<{ saved: number; skipped: string[]; files: number } | null>;
  handleCommitStationUploads: (definitions: MarkdownDefinition[]) => void;
  handleSaveDefinition: (
    def: MarkdownDefinition,
    isNew: boolean,
    options?: { keepModalOpen?: boolean },
  ) => Promise<boolean>;
  handleDeleteDefinition: (defId: string) => void;
  handleSaveMcpServer: (
    server: McpServerConfig,
    isNew: boolean,
  ) => void;
  handleDeleteMcpServer: (serverId: string) => void;
  handleToggleWorkflowMcp: (serverId: string) => void;
  handleUploadBinaryFile: (input: BinaryFileUploadSubmit) => Promise<boolean>;
  handleUploadFileForSkill: (file: File) => Promise<BinaryFileAsset | null>;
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
  handleAddStationAndConnect: (
    sourceStationId: string,
    definitionId: string,
    coords: { x: number; y: number },
  ) => void;
  handlePasteSubgraph: (stations: CanvasStation[], edges: PipelineEdge[]) => void;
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
  handlePublishWorkflow: (workflowId?: string) => Promise<void>;
  handleDiscardAndReloadWorkflow: () => Promise<void>;
  handleSaveWorkflowCollection: (input: WorkflowCollectionInput) => Promise<string | null>;
  handleAssignWorkflowsToCollection: (
    collectionId: string,
    workflowIds: string[],
    mode: 'toggle' | 'add',
  ) => Promise<boolean>;
  handleDeleteWorkflowCollection: (collectionId: string) => Promise<void>;
}

const UiChromeContext = createContext<UiChromeContextValue | null>(null);
const CatalogContext = createContext<CatalogContextValue | null>(null);
const EditorGraphContext = createContext<EditorGraphContextValue | null>(null);
const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [userPreferences, setUserPreferences] = useState<UserPreferences>(() =>
    loadUserPreferences(typeof window !== 'undefined' ? window.localStorage : null),
  );
  const [systemPrefersDark, setSystemPrefersDark] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (event: MediaQueryListEvent) => setSystemPrefersDark(event.matches);
    setSystemPrefersDark(media.matches);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  const theme = resolveTheme(userPreferences.themeMode, systemPrefersDark);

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
      initialSnapToGrid: userPreferences.canvasDefaults.snapToGrid,
    }),
  );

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

  const isDraggingTransaction = history.pendingSnapshot !== null;
  const cachedLintRef = useRef<PipelineLintReport | null>(null);
  const lintReport = useMemo(() => {
    if (isDraggingTransaction && cachedLintRef.current) {
      return cachedLintRef.current;
    }
    const next = lintPipeline(state);
    cachedLintRef.current = next;
    return next;
  }, [state, isDraggingTransaction]);

  const exportState = useMemo(
    () => applySharedNetworkPolicy(state, sharedNetworkPolicy),
    [state, sharedNetworkPolicy],
  );

  const shouldGenerateMarkdown =
    !isDraggingTransaction &&
    (ui.activeView === 'editor' ||
      ui.activeView === 'markdown' ||
      ui.activeModal?.type === 'export');
  const cachedMarkdownRef = useRef<string>('');
  const generatedMarkdown = useMemo(() => {
    if (!shouldGenerateMarkdown && cachedMarkdownRef.current) {
      return cachedMarkdownRef.current;
    }
    const next = generateWorkflowMarkdown(exportState, {
      harness: exportHarness,
      resolveVariables: ui.resolveVariables,
    });
    cachedMarkdownRef.current = next;
    return next;
  }, [exportState, exportHarness, ui.resolveVariables, shouldGenerateMarkdown]);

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

  useWorkspacePersistence({
    activeWorkflowId,
    currentState: state,
    theme,
    exportHarness,
    panelLayout: ui.panelLayout,
  });

  const updateUserPreferences = useCallback(
    (patch: {
      themeMode?: ThemeMode;
      defaultTargetHarness?: WorkflowHarness;
      canvasDefaults?: Partial<CanvasDefaultPreferences>;
    }) => {
      setUserPreferences((prev) => {
        const next: UserPreferences = {
          themeMode: patch.themeMode ?? prev.themeMode,
          defaultTargetHarness: patch.defaultTargetHarness ?? prev.defaultTargetHarness,
          canvasDefaults: patch.canvasDefaults
            ? { ...prev.canvasDefaults, ...patch.canvasDefaults }
            : prev.canvasDefaults,
        };
        return saveUserPreferences(window.localStorage, next);
      });
      if (typeof patch.canvasDefaults?.snapToGrid === 'boolean') {
        dispatchUi({ type: 'SET_SNAP_TO_GRID', enabled: patch.canvasDefaults.snapToGrid });
      }
    },
    [],
  );

  const setThemeMode = useCallback(
    (mode: ThemeMode) => {
      updateUserPreferences({ themeMode: mode });
    },
    [updateUserPreferences],
  );

  const toggleTheme = useCallback(() => {
    setUserPreferences((prev) => {
      const resolved = resolveTheme(prev.themeMode, systemPrefersDark);
      const nextMode = nextThemeModeFromToggle(resolved);
      return saveUserPreferences(window.localStorage, { ...prev, themeMode: nextMode });
    });
  }, [systemPrefersDark]);

  const resetLocalPreferences = useCallback(() => {
    clearStoredUserPreferences(window.localStorage);
    clearStoredLayoutAndHarness();
    const defaults = cloneDefaultPreferences();
    setUserPreferences(defaults);
    setExportHarness('opencode');
    dispatchUi({ type: 'SET_PANEL_LAYOUT', patch: { left: true, right: true } });
    dispatchUi({ type: 'SET_SNAP_TO_GRID', enabled: defaults.canvasDefaults.snapToGrid });
  }, []);

  const showNotice = useCallback((message: string) => {
    dispatchUi({ type: 'SET_NOTICE', notice: message });
    window.setTimeout(() => {
      dispatchUi({ type: 'CLEAR_NOTICE_IF_MATCH', notice: message });
    }, 3200);
  }, []);

  const openDefinitionEditor = useCallback(
    (
      definition: MarkdownDefinition | null,
      kind: EditableDefinitionKind,
      options?: { initialMarkdownView?: 'source' | 'preview' },
    ) => {
      dispatchUi({
        type: 'OPEN_EDITOR_TAB',
        definition,
        kind,
        initialMarkdownView: options?.initialMarkdownView,
      });
    },
    [],
  );

  const activateEditorTab = useCallback((tabId: string | null) => {
    dispatchUi({ type: 'ACTIVATE_EDITOR_TAB', tabId });
  }, []);

  const closeEditorTab = useCallback((tabId: string) => {
    dispatchUi({ type: 'CLOSE_EDITOR_TAB', tabId });
  }, []);

  const updateEditorTab = useCallback(
    (tabId: string, patch: Partial<Pick<OpenEditorTab, 'title' | 'isDirty'>>) => {
      dispatchUi({ type: 'UPDATE_EDITOR_TAB', tabId, patch });
    },
    [],
  );

  const syncSavedEditorTab = useCallback(
    (tabId: string, definition: Pick<MarkdownDefinition, 'id' | 'name'>) => {
      dispatchUi({ type: 'SYNC_SAVED_EDITOR_TAB', tabId, definition });
    },
    [],
  );

  const openModal = useCallback((modal: Exclude<ActiveModal, null>) => {
    if (modal.type === 'definition' && !modal.previewOnly) {
      const targetKind = modal.definition?.kind ?? modal.defaultKind;
      if (isTabEditableKind(targetKind)) {
        dispatchUi({
          type: 'OPEN_EDITOR_TAB',
          definition: modal.definition,
          kind: targetKind,
          initialMarkdownView: modal.initialMarkdownView,
        });
        return;
      }
    }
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

  const updateSharedNetworkPolicy = useCallback(
    (policy: WorkflowNetworkPolicy): boolean => {
      try {
        const saved = saveSharedNetworkPolicy(window.localStorage, policy);
        setSharedNetworkPolicy(saved);
        return true;
      } catch (error) {
        showNotice(
          error instanceof Error
            ? `Could not save network policy: ${error.message}`
            : 'Could not save network policy.',
        );
        return false;
      }
    },
    [showNotice],
  );

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.storageArea !== window.localStorage) return;
      try {
        setSharedNetworkPolicy(loadSharedNetworkPolicy(window.localStorage));
      } catch (error) {
        setSharedNetworkPolicy({ enabled: true, destinations: [] });
        showNotice(
          error instanceof Error
            ? `Invalid shared network policy; denying all calls: ${error.message}`
            : 'Invalid shared network policy; denying all calls.',
        );
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [showNotice]);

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

  const cloudSync = useCloudWorkspaceSync({
    onCatalogLoaded: handleCatalogLoaded,
    onNotify: showNotice,
  });

  const workspace = useMemo<WorkspaceCollection>(() => {
    const currentRecord: SavedWorkflowRecord = {
      id: activeWorkflowId,
      updatedAt: activeUpdatedAt,
      state,
    };
    const otherRemoteRecords = cloudSync.remoteWorkflows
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
  }, [activeWorkflowId, activeUpdatedAt, state, cloudSync.remoteWorkflows]);

  const hasUnpublishedChanges = useMemo(() => {
    const published = cloudSync.remoteWorkflows.find((rw) => rw.id === activeWorkflowId);
    if (!published) return false;
    return hasWorkflowUnpublishedChanges(state, published.state);
  }, [cloudSync.remoteWorkflows, activeWorkflowId, state]);

  const libraryHandlers = useLibraryHandlers({
    state,
    activeWorkflowId,
    selectedStation,
    dropContextRef,
    canContribute: cloudSync.canContribute,
    canEditDefinition: cloudSync.canEditDefinition,
    canDeleteDefinition: cloudSync.canDeleteDefinition,
    canEditMcpServer: cloudSync.canEditMcpServer,
    canDeleteMcpServer: cloudSync.canDeleteMcpServer,
    canEditBinaryFile: cloudSync.canEditBinaryFile,
    canDeleteBinaryFile: cloudSync.canDeleteBinaryFile,
    persistDefinition: cloudSync.persistDefinition,
    persistDefinitionsBatch: cloudSync.persistDefinitionsBatch,
    persistCatalogSkills: cloudSync.persistCatalogSkills,
    removeDefinition: cloudSync.removeDefinition,
    persistMcpServer: cloudSync.persistMcpServer,
    removeMcpServer: cloudSync.removeMcpServer,
    uploadAndPersistBinaryFile: cloudSync.uploadAndPersistBinaryFile,
    persistBinaryFileMetadata: cloudSync.persistBinaryFileMetadata,
    removeBinaryFile: cloudSync.removeBinaryFile,
    commitState,
    openModal,
    closeModal,
    showNotice,
    onDefinitionDeleted: (definitionId) =>
      dispatchUi({ type: 'REMOVE_EDITOR_TABS_FOR_DEFINITION', definitionId }),
  });

  const canvasHandlers = useCanvasHandlers({
    state,
    ui,
    dispatchUi,
    setHistory,
    setExportHarness,
    activeWorkflowHarness,
    selectedStation,
    commitState,
    openModal,
    showNotice,
  });

  const workflowHandlers = useWorkflowCollectionHandlers({
    state,
    historyPast: history.past.map((entry) => entry.state),
    workspace,
    activeWorkflowId,
    setActiveWorkflowId,
    setActiveUpdatedAt,
    setHistory,
    setExportHarness,
    dispatchUi,
    sharedNetworkPolicy,
    remoteWorkflows: cloudSync.remoteWorkflows,
    workflowCollections: cloudSync.workflowCollections,
    canContribute: cloudSync.canContribute,
    canEditWorkflow: cloudSync.canEditWorkflow,
    canDeleteWorkflow: cloudSync.canDeleteWorkflow,
    canEditCollection: cloudSync.canEditCollection,
    canDeleteCollection: cloudSync.canDeleteCollection,
    isWorkflowPublished: cloudSync.isWorkflowPublished,
    fetchFreshCatalog: cloudSync.fetchFreshCatalog,
    persistWorkflow: cloudSync.persistWorkflow,
    removeWorkflow: cloudSync.removeWorkflow,
    persistWorkflowCollection: cloudSync.persistWorkflowCollection,
    removeWorkflowCollection: cloudSync.removeWorkflowCollection,
    persistDefinitionsBatch: cloudSync.persistDefinitionsBatch,
    persistMcpServer: cloudSync.persistMcpServer,
    commitState,
    closeModal,
    showNotice,
  });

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
      state,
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
            canvasHandlers.handleAddStationToCanvas(def);
            showNotice(`Placed station: ${def.name}`);
          }
          break;
        }
        case 'toggle-station-def': {
          if (action.assigned) {
            canvasHandlers.handleRemoveFromStation(
              action.stationId,
              action.definitionId,
              action.kind,
            );
          } else {
            canvasHandlers.handleAssignToStation(
              action.stationId,
              action.definitionId,
              action.kind,
            );
          }
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          break;
        }
        case 'toggle-workflow-mcp':
          canvasHandlers.handleToggleWorkflowMcp(action.serverId);
          break;
        case 'create-mcp-server':
          openModal({ type: 'mcp', server: null });
          break;
        case 'switch-workflow':
          workflowHandlers.handleSwitchWorkflow(action.workflowId);
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          break;
        case 'new-workflow':
          openModal({
            type: 'new-workflow',
            initialHarness: userPreferences.defaultTargetHarness,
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
          canvasHandlers.handleAutoLayout();
          break;
        case 'fit-view':
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          dispatchUi({
            type: 'REQUEST_ZOOM',
            command: { kind: 'fit', nonce: Date.now() },
          });
          break;
        case 'undo':
          canvasHandlers.handleUndo();
          break;
        case 'redo':
          canvasHandlers.handleRedo();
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
        case 'export-diagram-svg':
        case 'export-diagram-png':
        case 'copy-diagram-svg':
        case 'copy-diagram-mermaid': {
          if (state.stations.length === 0) {
            showNotice('Add at least one station to the canvas to export a diagram');
            break;
          }
          const options: DiagramExportOptions = {
            theme: 'auto',
            includeTitle: true,
            includeArtifactLinks: false,
            mermaidDirection: 'LR',
          };
          const title = state.workflow.title.trim() || 'Untitled AI Pipeline';
          const stem = slugifyDiagramName(title);
          void (async () => {
            try {
              if (action.type === 'copy-diagram-mermaid') {
                await copyText(generateMermaidFlowchart(state, 'LR'));
                showNotice('Copied Mermaid flowchart to clipboard');
              } else if (action.type === 'copy-diagram-svg') {
                await copyText(generateDiagramSvg(state, options, theme === 'dark'));
                showNotice('Copied SVG diagram to clipboard');
              } else {
                const svg = generateDiagramSvg(state, options, theme === 'dark');
                if (action.type === 'export-diagram-png') {
                  await downloadDiagramPng(svg, `${stem}.png`);
                  showNotice(`Downloaded ${stem}.png (2x)`);
                } else {
                  downloadTextFile(`${stem}.svg`, svg, 'image/svg+xml;charset=utf-8');
                  showNotice(`Downloaded ${stem}.svg`);
                }
              }
            } catch (error) {
              showNotice(error instanceof Error ? error.message : 'Could not export the diagram');
            }
          })();
          break;
        }
        case 'create-definition':
          openModal({ type: 'definition', definition: null, defaultKind: action.kind });
          break;
      }
    },
    [
      state,
      state.definitions,
      userPreferences.defaultTargetHarness,
      canvasHandlers,
      workflowHandlers,
      toggleTheme,
      toggleSnapToGrid,
      openModal,
      showNotice,
      theme,
    ],
  );

  const closeDrawer = useCallback(() => {
    dispatchUi({ type: 'SET_DRAWER', drawer: null });
  }, []);
  const selectStation = useCallback((stationId: string) => {
    dispatchUi({ type: 'SELECT_STATION', stationId });
  }, []);
  const { draggingDefinition, setDraggingDefinition, touchDrag, handleStartTouchDrag } =
    useTouchDrag({
      onCloseDrawer: closeDrawer,
      onAssignToStation: canvasHandlers.handleAssignToStation,
      onSelectStation: selectStation,
      onAssignGlobal: canvasHandlers.handleAssignGlobal,
      onAddStationToCanvas: canvasHandlers.handleAddStationToCanvas,
    });

  useEditorShortcuts({
    activeView: ui.activeView,
    hasActiveEditorTab: ui.activeEditorTabId !== null,
    activeModal: ui.activeModal,
    activePopover: ui.activePopover,
    selectedStationId: ui.selectedStationId,
    selectedEdgeId: ui.selectedEdgeId,
    snapToGridEnabled: ui.snapToGridEnabled,
    onToggleCommandPalette: () => dispatchUi({ type: 'TOGGLE_COMMAND_PALETTE' }),
    onUndo: canvasHandlers.handleUndo,
    onRedo: canvasHandlers.handleRedo,
    onDuplicateStation: canvasHandlers.handleDuplicateStation,
    onDeleteEdge: canvasHandlers.handleDeleteEdge,
    onDeleteStation: canvasHandlers.handleDeleteStation,
    onNudgeStation: canvasHandlers.handleNudgeStation,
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

  const uiChromeValue = useMemo<UiChromeContextValue>(
    () => ({
      theme,
      themeMode: userPreferences.themeMode,
      setThemeMode,
      toggleTheme,
      userPreferences,
      updateUserPreferences,
      resetLocalPreferences,
      exportHarness,
      setExportHarness,
      ui,
      dispatchUi,
      draggingDefinition,
      setDraggingDefinition,
      touchDrag,
      handleStartTouchDrag,
      showNotice,
      openModal,
      closeModal,
      openDefinitionEditor,
      activateEditorTab,
      closeEditorTab,
      updateEditorTab,
      syncSavedEditorTab,
      toggleSnapToGrid,
    }),
    [
      theme,
      userPreferences,
      setThemeMode,
      toggleTheme,
      updateUserPreferences,
      resetLocalPreferences,
      exportHarness,
      ui,
      draggingDefinition,
      setDraggingDefinition,
      touchDrag,
      handleStartTouchDrag,
      showNotice,
      openModal,
      closeModal,
      openDefinitionEditor,
      activateEditorTab,
      closeEditorTab,
      updateEditorTab,
      syncSavedEditorTab,
      toggleSnapToGrid,
    ],
  );

  const catalogValue = useMemo<CatalogContextValue>(
    () => ({
      cloudSyncStatus: cloudSync.cloudSyncStatus,
      cloudError: cloudSync.cloudError,
      lastSyncedAt: cloudSync.lastSyncedAt,
      canContribute: cloudSync.canContribute,
      workflowCollections: cloudSync.workflowCollections,
      canEditDefinition: cloudSync.canEditDefinition,
      canDeleteDefinition: cloudSync.canDeleteDefinition,
      canEditMcpServer: cloudSync.canEditMcpServer,
      canDeleteMcpServer: cloudSync.canDeleteMcpServer,
      canEditBinaryFile: cloudSync.canEditBinaryFile,
      canDeleteBinaryFile: cloudSync.canDeleteBinaryFile,
      canEditWorkflow: cloudSync.canEditWorkflow,
      canDeleteWorkflow: cloudSync.canDeleteWorkflow,
      canEditCollection: cloudSync.canEditCollection,
      canDeleteCollection: cloudSync.canDeleteCollection,
      isWorkflowPublished: cloudSync.isWorkflowPublished,
      skillUploadError: libraryHandlers.skillUploadError,
      clearSkillUploadError: libraryHandlers.clearSkillUploadError,
      handleReloadCatalog: cloudSync.reloadCatalog,
    }),
    [
      cloudSync.cloudSyncStatus,
      cloudSync.cloudError,
      cloudSync.lastSyncedAt,
      cloudSync.canContribute,
      cloudSync.workflowCollections,
      cloudSync.canEditDefinition,
      cloudSync.canDeleteDefinition,
      cloudSync.canEditMcpServer,
      cloudSync.canDeleteMcpServer,
      cloudSync.canEditBinaryFile,
      cloudSync.canDeleteBinaryFile,
      cloudSync.canEditWorkflow,
      cloudSync.canDeleteWorkflow,
      cloudSync.canEditCollection,
      cloudSync.canDeleteCollection,
      cloudSync.isWorkflowPublished,
      libraryHandlers.skillUploadError,
      libraryHandlers.clearSkillUploadError,
      cloudSync.reloadCatalog,
    ],
  );

  const editorGraphValue = useMemo<EditorGraphContextValue>(
    () => ({
      workspace,
      state,
      exportState,
      sharedNetworkPolicy,
      updateSharedNetworkPolicy,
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
      hasUnpublishedChanges,
    }),
    [
      workspace,
      state,
      exportState,
      sharedNetworkPolicy,
      updateSharedNetworkPolicy,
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
      hasUnpublishedChanges,
    ],
  );

  const value = useMemo<WorkspaceContextValue>(
    () => ({
      ...uiChromeValue,
      ...catalogValue,
      ...editorGraphValue,
      ...libraryHandlers,
      ...canvasHandlers,
      ...workflowHandlers,
      handleFocusLintTarget,
      handleExecuteCommand,
    }),
    [
      uiChromeValue,
      catalogValue,
      editorGraphValue,
      libraryHandlers,
      canvasHandlers,
      workflowHandlers,
      handleFocusLintTarget,
      handleExecuteCommand,
    ],
  );

  return (
    <UiChromeContext.Provider value={uiChromeValue}>
      <CatalogContext.Provider value={catalogValue}>
        <EditorGraphContext.Provider value={editorGraphValue}>
          <WorkspaceContext.Provider value={value}>{children}</WorkspaceContext.Provider>
        </EditorGraphContext.Provider>
      </CatalogContext.Provider>
    </UiChromeContext.Provider>
  );
}

export function useUiChrome(): UiChromeContextValue {
  const ctx = useContext(UiChromeContext);
  if (!ctx) {
    throw new Error('useUiChrome must be used inside a WorkspaceProvider');
  }
  return ctx;
}

export function useCatalog(): CatalogContextValue {
  const ctx = useContext(CatalogContext);
  if (!ctx) {
    throw new Error('useCatalog must be used inside a WorkspaceProvider');
  }
  return ctx;
}

export function useEditorGraph(): EditorGraphContextValue {
  const ctx = useContext(EditorGraphContext);
  if (!ctx) {
    throw new Error('useEditorGraph must be used inside a WorkspaceProvider');
  }
  return ctx;
}

export function useWorkspace(): WorkspaceContextValue {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used inside a WorkspaceProvider');
  }
  return ctx;
}
