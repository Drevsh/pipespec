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
import type { ImportCommitMode } from '../components/ImportModal';
import type { CreateWorkflowInput } from '../components/NewWorkflowModal';
import {
  PIPELINE_PRESETS,
  STARTER_DEFINITIONS,
  type PipelinePreset,
} from '../data/starterLibrary';
import { useEditorShortcuts } from '../hooks/useEditorShortcuts';
import { useTouchDrag, type TouchDragState } from '../hooks/useTouchDrag';
import {
  loadInitialHarness,
  loadInitialPanelLayout,
  loadInitialTheme,
  loadSavedWorkspace,
  useWorkspacePersistence,
} from '../hooks/useWorkspacePersistence';
import type {
  CanvasStation,
  DefinitionKind,
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  PipelineState,
  WorkflowConfig,
  WorkflowHarness,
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
  autoLayoutStations,
  generateWorkflowMarkdown,
  snapToGrid,
} from '../utils/workflowGenerator';
import { normalizePipelineState } from '../utils/workspaceMigrations';
import {
  addWorkflowToWorkspace,
  deleteWorkspaceWorkflow,
  duplicateWorkspaceWorkflow,
  getActiveWorkflowRecord,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
  switchWorkspaceWorkflow,
  upsertActiveWorkflowState,
  type WorkspaceCollection,
} from '../utils/workspaceStore';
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
  handleSaveDefinition: (def: MarkdownDefinition, isNew: boolean) => void;
  handleDeleteDefinition: (defId: string) => void;
  handleSaveMcpServer: (
    server: McpServerConfig,
    isNew: boolean,
    assignToWorkflow: boolean,
  ) => void;
  handleDeleteMcpServer: (serverId: string) => void;
  handleToggleWorkflowMcp: (serverId: string) => void;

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
  handleCreateNewWorkflow: (input: CreateWorkflowInput) => void;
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
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [exportHarness, setExportHarness] =
    useState<ExportHarnessPreset>(loadInitialHarness);
  const [workspace, setWorkspace] = useState<WorkspaceCollection>(loadSavedWorkspace);
  const [history, setHistory] = useState<HistoryState<PipelineState>>(() =>
    createHistoryState(getActiveWorkflowRecord(workspace).state),
  );
  const state = history.present;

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

  const generatedMarkdown = useMemo(
    () =>
      generateWorkflowMarkdown(state, {
        harness: exportHarness,
        resolveVariables: ui.resolveVariables,
      }),
    [state, exportHarness, ui.resolveVariables],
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
    },
    [],
  );

  // Sync present history state into the shared v2 workspace collection
  useEffect(() => {
    setWorkspace((prev) => {
      const active = getActiveWorkflowRecord(prev);
      if (active.state === state) return prev;
      return upsertActiveWorkflowState(prev, state);
    });
  }, [state]);

  // Debounced localStorage persistence for workspace + theme + harness + panel layout
  useWorkspacePersistence({
    workspace,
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

  // Definition & MCP handlers
  const handleUploadFiles = useCallback(
    async (files: FileList | File[], forcedKind: DefinitionKind) => {
      const list = Array.from(files);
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
          ? `Uploaded ${imported[0].name} as ${imported[0].kind}`
          : `Uploaded ${imported.length} ${forcedKind} definitions`;

      showNotice(
        validationIssueCount > 0
          ? `${baseMessage} (${validationIssueCount} with frontmatter validation issues — click Edit to review)`
          : baseMessage,
      );
    },
    [commitState, showNotice],
  );

  const handleSaveDefinition = useCallback(
    (def: MarkdownDefinition, isNew: boolean) => {
      commitState(
        (prev) => {
          const definitions = isNew
            ? [def, ...prev.definitions]
            : prev.definitions.map((d) => (d.id === def.id ? def : d));
          return { ...prev, definitions };
        },
        isNew ? `Add ${def.name}` : `Edit ${def.name}`,
      );
      closeModal();
      showNotice(isNew ? `Added ${def.name} to library` : `Updated ${def.name}`);
    },
    [commitState, closeModal, showNotice],
  );

  const handleDeleteDefinition = useCallback(
    (defId: string) => {
      const targetDef = state.definitions.find((d) => d.id === defId);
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
      showNotice('Deleted markdown definition from library');
    },
    [state.definitions, commitState, closeModal, showNotice],
  );

  const handleSaveMcpServer = useCallback(
    (server: McpServerConfig, isNew: boolean, assignToWorkflow: boolean) => {
      commitState(
        (prev) => {
          const currentServers = prev.mcpServers || [];
          const nextServers = isNew
            ? [server, ...currentServers]
            : currentServers.map((s) => (s.id === server.id ? server : s));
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
          ? `Added MCP server ${server.name}${assignToWorkflow ? ' and assigned to workflow' : ''}`
          : `Updated MCP server ${server.name}`,
      );
    },
    [commitState, closeModal, showNotice],
  );

  const handleDeleteMcpServer = useCallback(
    (serverId: string) => {
      const target = (state.mcpServers || []).find((s) => s.id === serverId);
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
        showNotice(`Deleted MCP server ${target.name}`);
      }
    },
    [state.mcpServers, commitState, closeModal, showNotice],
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

  const handleAddStationToCanvas = useCallback(
    (def: MarkdownDefinition, coords?: { x: number; y: number }) => {
      const newId = `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      commitState(
        (prev) => {
          const lastStation = prev.stations[prev.stations.length - 1];
          const rawX = coords ? coords.x : lastStation ? lastStation.x + 336 : 48;
          const rawY = coords ? coords.y : lastStation ? lastStation.y : 120;
          const nextX = ui.snapToGridEnabled ? snapToGrid(rawX) : Math.round(rawX);
          const nextY = ui.snapToGridEnabled ? snapToGrid(rawY) : Math.round(rawY);
          const node: CanvasStation = {
            id: newId,
            definitionId: def.id,
            label: def.name,
            x: nextX,
            y: nextY,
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
            return {
              ...prev,
              workflow: { ...prev.workflow, workflowTemplateId: defId },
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
            return {
              ...prev,
              workflow: { ...prev.workflow, workflowTemplateId: null },
            };
          }
          return prev;
        },
        `Remove global ${kind}`,
      );
    },
    [commitState],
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
        if (state.workflow.workflowTemplateId === def.id) {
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

  // Workspace multi-workflow actions (now powered by shared root library!)
  const handleCreateNewWorkflow = useCallback(
    (input: CreateWorkflowInput) => {
      const label = getWorkflowHarnessLabel(input.targetHarness);
      let nextState: PipelineState;

      if (input.presetId === 'blank') {
        const starterById = new Map(STARTER_DEFINITIONS.map((d) => [d.id, d]));
        const existingIds = new Set(workspace.definitions.map((d) => d.id));
        const mergedDefinitions = [
          ...workspace.definitions,
          ...STARTER_DEFINITIONS.filter((d) => !existingIds.has(d.id)).map((d) => ({
            ...starterById.get(d.id)!,
            tags: [...d.tags],
          })),
        ];
        nextState = {
          workflow: {
            title: input.title,
            slug: slugify(input.title),
            description:
              input.description ||
              `Modular ${label} multi-agent workflow built with PipeSpec.`,
            executionNotes: '',
            targetHarness: input.targetHarness,
            globalAgentIds: [],
            globalSkillIds: [],
            mcpServerIds: [],
            workflowTemplateId: null,
            inlineDefinitions: false,
            variables: [],
          },
          definitions: mergedDefinitions,
          mcpServers: mergeMcpServers(STARTER_MCP_SERVERS, workspace.mcpServers),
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
            slug: slugify(input.title),
            description: input.description || built.workflow.description,
            targetHarness: input.targetHarness,
          },
          mcpServers: mergeMcpServers(
            built.mcpServers || STARTER_MCP_SERVERS,
            workspace.mcpServers,
          ),
        };
      }

      const added = addWorkflowToWorkspace(
        upsertActiveWorkflowState(workspace, state),
        nextState,
      );
      setWorkspace(added.workspace);
      setHistory(createHistoryState(added.record.state));
      setExportHarness(getDefaultExportHarness(input.targetHarness));
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: added.record.state.stations[0]?.id ?? null,
      });
      closeModal();
      dispatchUi({ type: 'SET_VIEW', view: 'editor' });
      showNotice(`Created ${label} workflow: ${input.title}`);
    },
    [workspace, state, closeModal, showNotice],
  );

  const handleSwitchWorkflow = useCallback(
    (workflowId: string) => {
      if (workflowId === workspace.activeWorkflowId) return;
      const synced = upsertActiveWorkflowState(workspace, state);
      const nextWorkspace = switchWorkspaceWorkflow(synced, workflowId);
      const targetRecord = getActiveWorkflowRecord(nextWorkspace);
      if (!targetRecord) return;
      setWorkspace(nextWorkspace);
      setHistory(createHistoryState(targetRecord.state));
      setExportHarness(
        getDefaultExportHarness(targetRecord.state.workflow.targetHarness || 'opencode'),
      );
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: targetRecord.state.stations[0]?.id ?? null,
      });
      showNotice(`Switched to ${targetRecord.state.workflow.title || 'Untitled AI Pipeline'}`);
    },
    [workspace, state, showNotice],
  );

  const handleDuplicateWorkflow = useCallback(
    (workflowId: string) => {
      const synced = upsertActiveWorkflowState(workspace, state);
      const { workspace: nextWorkspace, record } = duplicateWorkspaceWorkflow(
        synced,
        workflowId,
      );
      if (!record) return;
      setWorkspace(nextWorkspace);
      setHistory(createHistoryState(record.state));
      setExportHarness(
        getDefaultExportHarness(record.state.workflow.targetHarness || 'opencode'),
      );
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: record.state.stations[0]?.id ?? null,
      });
      showNotice(`Duplicated workflow as ${record.state.workflow.title}`);
    },
    [workspace, state, showNotice],
  );

  const handleDeleteWorkflow = useCallback(
    (workflowId: string) => {
      if (workspace.workflows.length <= 1) return;
      const synced = upsertActiveWorkflowState(workspace, state);
      const removed = synced.workflows.find((w) => w.id === workflowId);
      const nextWorkspace = deleteWorkspaceWorkflow(synced, workflowId);
      const nextActive = getActiveWorkflowRecord(nextWorkspace);
      setWorkspace(nextWorkspace);
      if (synced.activeWorkflowId === workflowId && nextActive) {
        setHistory(createHistoryState(nextActive.state));
        setExportHarness(
          getDefaultExportHarness(nextActive.state.workflow.targetHarness || 'opencode'),
        );
        dispatchUi({
          type: 'SELECT_STATION',
          stationId: nextActive.state.stations[0]?.id ?? null,
        });
      }
      if (removed) {
        showNotice(`Deleted workflow "${removed.state.workflow.title}"`);
      }
    },
    [workspace, state, showNotice],
  );

  const handleExportWorkspaceBackup = useCallback(() => {
    const synced = upsertActiveWorkflowState(workspace, state);
    const json = serializeWorkspaceBackup(synced);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'pipespec-workspace-backup.json';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showNotice(`Backed up ${synced.workflows.length} workflow(s) to JSON`);
  }, [workspace, state, showNotice]);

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
            (prev) => ({
              ...prev,
              workflow: {
                ...prev.workflow,
                ...parsed.workflow,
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
          showNotice(`Restored pipeline from ${file.name}`);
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
          const restoredWs = parsedBackup.workspace;
          const active = getActiveWorkflowRecord(restoredWs);
          setWorkspace(restoredWs);
          setHistory(createHistoryState(active.state));
          setExportHarness(
            getDefaultExportHarness(active.state.workflow.targetHarness || 'opencode'),
          );
          dispatchUi({
            type: 'SELECT_STATION',
            stationId: active.state.stations[0]?.id ?? null,
          });
          dispatchUi({ type: 'SET_VIEW', view: 'editor' });
          showNotice(
            `Restored ${restoredWs.workflows.length} workflow(s) from ${file.name}`,
          );
          return;
        }
        await handleImportPipelineJson(file);
      } catch {
        showNotice('Could not read workspace backup file.');
      }
    },
    [handleImportPipelineJson, showNotice],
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
        (prev) => {
          const builtIds = new Set(next.definitions.map((d) => d.id));
          const customDefs = prev.definitions.filter((d) => !builtIds.has(d.id));
          return {
            ...next,
            definitions: [...customDefs, ...next.definitions],
            mcpServers: mergeMcpServers(
              next.mcpServers || STARTER_MCP_SERVERS,
              prev.mcpServers || [],
            ),
          };
        },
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
        const restoredWs = bundle.workspaceBackup;
        const active = getActiveWorkflowRecord(restoredWs);
        setWorkspace(restoredWs);
        setHistory(createHistoryState(active.state));
        setExportHarness(
          getDefaultExportHarness(active.state.workflow.targetHarness || 'opencode'),
        );
        dispatchUi({
          type: 'SELECT_STATION',
          stationId: active.state.stations[0]?.id ?? null,
        });
        dispatchUi({ type: 'SET_VIEW', view: 'editor' });
        showNotice(
          `Restored ${restoredWs.workflows.length} workflow(s) from ${bundle.sourceLabel}`,
        );
        return;
      }

      if (mode === 'merge-library') {
        const incomingMcp = bundle.mcpServers || [];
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
          `Import ${bundle.definitions.length + incomingMcp.length} item(s)`,
        );
        const parts = [
          bundle.definitions.length > 0 ? `${bundle.definitions.length} definition(s)` : null,
          incomingMcp.length > 0 ? `${incomingMcp.length} MCP server(s)` : null,
        ].filter(Boolean);
        showNotice(`Imported ${parts.join(' and ')} into your active workflow`);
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
      const { workspace: updatedWs, record } = addWorkflowToWorkspace(
        upsertActiveWorkflowState(workspace, state),
        builtState,
      );
      setWorkspace(updatedWs);
      setHistory(createHistoryState(record.state));
      setExportHarness(getDefaultExportHarness(targetHarness));
      dispatchUi({
        type: 'SELECT_STATION',
        stationId: record.state.stations[0]?.id ?? null,
      });
      dispatchUi({ type: 'SET_VIEW', view: 'editor' });
      showNotice(
        `Imported "${record.state.workflow.title}" (${record.state.stations.length} stations, ${bundle.definitions.length} files)`,
      );
    },
    [workspace, state, commitState, showNotice],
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
          dispatchUi({ type: 'SET_VIEW', view: action.view });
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
    handleSaveDefinition,
    handleDeleteDefinition,
    handleSaveMcpServer,
    handleDeleteMcpServer,
    handleToggleWorkflowMcp,
    handleAddStationToCanvas,
    handleDropNewStation,
    handleBeginStationDrag,
    handleMoveStation,
    handleEndStationDrag,
    handleUpdateStation,
    handleDuplicateStation,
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
    handleSwitchWorkflow,
    handleDuplicateWorkflow,
    handleDeleteWorkflow,
    handleExportWorkspaceBackup,
    handleImportWorkspaceBackup,
    handleLoadPreset,
    handleCommitImport,
    handleFocusLintTarget,
    handleExecuteCommand,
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
