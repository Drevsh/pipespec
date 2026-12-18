import {
  useCallback,
  useRef,
  type Dispatch,
  type SetStateAction,
} from 'react';
import type { PipelinePreset } from '../data/starterLibrary';
import { getInitialStationWidth, getStationWidth } from '../features/canvas/canvasGeometry';
import type {
  CanvasPhaseFrame,
  CanvasStickyNote,
  CanvasStation,
  DefinitionKind,
  ExportHarnessPreset,
  MarkdownDefinition,
  PipelineEdge,
  PipelineState,
  WorkflowConfig,
  WorkflowHarness,
} from '../types/pipeline';
import { applyBulkStationAction, type BulkStationAction } from '../utils/bulkStations';
import {
  addStationsToCanvasPhaseFrame,
  createCanvasPhaseFrame,
  createCanvasStickyNote,
  normalizeCanvasAnnotations,
  pruneCanvasAnnotations,
  removeStationsFromCanvasPhaseFrame,
  MAX_CANVAS_PHASE_FRAME_MEMBERS,
  MAX_CANVAS_PHASE_FRAMES,
  MAX_CANVAS_PHASE_FRAME_LABEL_LENGTH,
  MAX_CANVAS_STICKY_NOTES,
  MAX_CANVAS_STICKY_NOTE_LENGTH,
} from '../utils/canvasAnnotations';
import {
  getDefaultExportHarness,
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
} from '../utils/frontmatterValidator';
import {
  beginHistoryTransaction,
  endHistoryTransaction,
  redoHistory,
  undoHistory,
  updateHistoryTransaction,
  type HistoryState,
} from '../utils/historyReducer';
import { checkMcpServerHarnessCompatibility, type McpConfigTarget } from '../utils/mcpConfig';
import { autoLayoutStations, snapToGrid } from '../utils/workflowGenerator';
import { getWorkflowPolicyIds } from '../utils/workflowPolicies';
import type { ActiveModal, EditorUiAction, EditorUiState } from './uiReducer';

let bulkIdCounter = 0;

export interface UseCanvasHandlersDeps {
  state: PipelineState;
  ui: EditorUiState;
  dispatchUi: Dispatch<EditorUiAction>;
  setHistory: Dispatch<SetStateAction<HistoryState<PipelineState>>>;
  setExportHarness: (harness: ExportHarnessPreset) => void;
  activeWorkflowHarness: WorkflowHarness;
  selectedStation: CanvasStation | null;
  commitState: (updater: (prev: PipelineState) => PipelineState, label: string) => void;
  openModal: (modal: Exclude<ActiveModal, null>) => void;
  showNotice: (message: string) => void;
}

export function useCanvasHandlers(deps: UseCanvasHandlersDeps) {
  const {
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
  } = deps;

  const nudgeCommitTimerRef = useRef<number | null>(null);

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
  }, [dispatchUi, setHistory, ui.selectedStationId, ui.selectedEdgeId, showNotice]);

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
  }, [dispatchUi, setHistory, ui.selectedStationId, ui.selectedEdgeId, showNotice]);

  const handleBulkStations = useCallback(
    (stationIds: string[], action: BulkStationAction) => {
      if (action.kind === 'assign') {
        const def = state.definitions.find(
          (item) => item.id === action.definitionId && item.kind === action.definitionKind,
        );
        if (!def || !isDefinitionCompatibleWithHarness(def, activeWorkflowHarness)) {
          showNotice('The selected definition is unavailable or incompatible with this harness.');
          return;
        }
      }
      const chosen = new Set(stationIds);
      const stationCount = state.stations.filter((station) => chosen.has(station.id)).length;
      if (stationCount < 2) return;
      const edgeCount = state.edges.filter(
        (edge) => chosen.has(edge.sourceId) && chosen.has(edge.targetId),
      ).length;
      const existingIds = new Set([
        ...state.stations.map((station) => station.id),
        ...state.edges.map((edge) => edge.id),
      ]);
      const timestamp = Date.now().toString(36);
      const makeId = (prefix: string) => {
        let id: string;
        do {
          id = `${prefix}-${timestamp}-${++bulkIdCounter}`;
        } while (existingIds.has(id));
        existingIds.add(id);
        return id;
      };
      const stationIdsForCopies =
        action.kind === 'duplicate' ? Array.from({ length: stationCount }, () => makeId('st')) : [];
      const edgeIdsForCopies =
        action.kind === 'duplicate' ? Array.from({ length: edgeCount }, () => makeId('edge')) : [];
      const labels: Record<BulkStationAction['kind'], string> = {
        delete: 'Delete stations',
        duplicate: 'Duplicate stations',
        assign: 'Assign to stations',
        'align-x': 'Align stations',
        'align-y': 'Align stations',
        'distribute-x': 'Distribute stations',
        'distribute-y': 'Distribute stations',
      };
      commitState((prev) => {
        let stationIndex = 0;
        let edgeIndex = 0;
        return applyBulkStationAction(prev, stationIds, action, (prefix) =>
          prefix === 'st' ? stationIdsForCopies[stationIndex++] : edgeIdsForCopies[edgeIndex++],
        );
      }, labels[action.kind]);
      if (action.kind === 'delete') dispatchUi({ type: 'CLEAR_SELECTION' });
    },
    [
      state.stations,
      state.edges,
      state.definitions,
      activeWorkflowHarness,
      commitState,
      dispatchUi,
      showNotice,
    ],
  );

  const handleDuplicateStation = useCallback(
    (stationId: string) => {
      const original = state.stations.find((s) => s.id === stationId);
      if (!original) return;

      const baseLabel = original.label.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
      const existingLabels = new Set(state.stations.map((s) => s.label.trim().toLowerCase()));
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
    [state.stations, commitState, dispatchUi, showNotice],
  );

  const handleNudgeStation = useCallback(
    (stationId: string, dx: number, dy: number) => {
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
    },
    [setHistory],
  );

  const handleDeleteStation = useCallback(
    (stationId: string) => {
      const target = state.stations.find((s) => s.id === stationId);
      commitState(
        (prev) => {
          const stations = prev.stations.filter((s) => s.id !== stationId);
          return {
            ...prev,
            stations,
            edges: prev.edges.filter((e) => e.sourceId !== stationId && e.targetId !== stationId),
            canvasAnnotations: pruneCanvasAnnotations(prev.canvasAnnotations, stations),
          };
        },
        target ? `Delete ${target.label}` : 'Delete station',
      );
      if (ui.selectedStationId === stationId) {
        dispatchUi({ type: 'SELECT_STATION', stationId: null });
      }
      if (target) {
        showNotice(`Removed ${target.label} (Ctrl+Z to undo)`);
      }
    },
    [state.stations, ui.selectedStationId, commitState, dispatchUi, showNotice],
  );

  const handleCreateCanvasPhaseFrame = useCallback(
    (stationIds: string[]) => {
      const annotations = normalizeCanvasAnnotations(state.canvasAnnotations, state.stations);
      if (annotations.phaseFrames.length >= MAX_CANVAS_PHASE_FRAMES) {
        showNotice(`A workflow can have at most ${MAX_CANVAS_PHASE_FRAMES} phase frames.`);
        return undefined;
      }
      const createdFrame = createCanvasPhaseFrame(
        stationIds,
        state.stations,
        annotations.phaseFrames,
      );
      if (!createdFrame) return undefined;
      commitState(
        (prev) => {
          const current = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          return {
            ...prev,
            canvasAnnotations: {
              ...current,
              phaseFrames: [...current.phaseFrames, createdFrame],
            },
          };
        },
        'Add phase frame',
      );
      return createdFrame.id;
    },
    [state.canvasAnnotations, state.stations, commitState, showNotice],
  );

  const handleAddStationsToCanvasPhaseFrame = useCallback(
    (frameId: string, stationIds: string[]) => {
      const current = normalizeCanvasAnnotations(state.canvasAnnotations, state.stations);
      const target = current.phaseFrames.find((frame) => frame.id === frameId);
      if (!target) return;
      const addedCount = stationIds.filter(
        (id) => !target.stationIds.includes(id) && state.stations.some((station) => station.id === id),
      ).length;
      if (target.stationIds.length + addedCount > MAX_CANVAS_PHASE_FRAME_MEMBERS) {
        showNotice(`A phase frame can contain at most ${MAX_CANVAS_PHASE_FRAME_MEMBERS} stations.`);
      }
      const next = addStationsToCanvasPhaseFrame(
        current,
        frameId,
        stationIds,
        state.stations,
      );
      const nextTarget = next.phaseFrames.find((frame) => frame.id === frameId);
      if (!nextTarget || nextTarget.stationIds.length === target.stationIds.length) return;
      commitState(
        (prev) => {
          const annotations = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          const next = addStationsToCanvasPhaseFrame(
            annotations,
            frameId,
            stationIds,
            prev.stations,
          );
          return { ...prev, canvasAnnotations: next };
        },
        'Add stations to phase frame',
      );
    },
    [state.canvasAnnotations, state.stations, commitState, showNotice],
  );

  const handleRenameCanvasPhaseFrame = useCallback(
    (frameId: string, label: string) => {
      const nextLabel =
        label.trim().slice(0, MAX_CANVAS_PHASE_FRAME_LABEL_LENGTH) || 'New phase';
      commitState(
        (prev) => {
          const annotations = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          const current = annotations.phaseFrames.find((frame) => frame.id === frameId);
          if (!current || current.label === nextLabel) return prev;
          return {
            ...prev,
            canvasAnnotations: {
              ...annotations,
              phaseFrames: annotations.phaseFrames.map((frame) =>
                frame.id === frameId ? { ...frame, label: nextLabel } : frame,
              ),
            },
          };
        },
        'Rename phase frame',
      );
    },
    [commitState],
  );

  const handleRemoveStationsFromCanvasPhaseFrame = useCallback(
    (frameId: string, stationIds: string[]) => {
      commitState(
        (prev) => {
          const annotations = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          const next = removeStationsFromCanvasPhaseFrame(annotations, frameId, stationIds);
          if (next.phaseFrames.length === annotations.phaseFrames.length &&
            next.phaseFrames.every((frame, index) =>
              frame.stationIds.length === annotations.phaseFrames[index]?.stationIds.length
            )
          ) {
            return prev;
          }
          return { ...prev, canvasAnnotations: next };
        },
        'Remove stations from phase frame',
      );
    },
    [commitState],
  );

  const handleDeleteCanvasPhaseFrame = useCallback(
    (frameId: string) => {
      commitState(
        (prev) => {
          const annotations = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          if (!annotations.phaseFrames.some((frame) => frame.id === frameId)) return prev;
          return {
            ...prev,
            canvasAnnotations: {
              ...annotations,
              phaseFrames: annotations.phaseFrames.filter((frame) => frame.id !== frameId),
            },
          };
        },
        'Delete phase frame',
      );
    },
    [commitState],
  );

  const handleAddCanvasStickyNote = useCallback(
    (x: number, y: number) => {
      const annotations = normalizeCanvasAnnotations(state.canvasAnnotations, state.stations);
      if (annotations.stickyNotes.length >= MAX_CANVAS_STICKY_NOTES) {
        showNotice(`A workflow can have at most ${MAX_CANVAS_STICKY_NOTES} sticky notes.`);
        return undefined;
      }
      const createdNote = createCanvasStickyNote(x, y, annotations.stickyNotes);
      commitState(
        (prev) => {
          const current = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          return {
            ...prev,
            canvasAnnotations: {
              ...current,
              stickyNotes: [...current.stickyNotes, createdNote],
            },
          };
        },
        'Add sticky note',
      );
      return createdNote.id;
    },
    [state.canvasAnnotations, state.stations, commitState, showNotice],
  );

  const handleUpdateCanvasStickyNote = useCallback(
    (noteId: string, patch: Partial<Pick<CanvasStickyNote, 'text' | 'x' | 'y'>>) => {
      commitState(
        (prev) => {
          const annotations = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          const note = annotations.stickyNotes.find((item) => item.id === noteId);
          if (!note) return prev;
          const text = patch.text?.slice(0, MAX_CANVAS_STICKY_NOTE_LENGTH) ?? note.text;
          const x = typeof patch.x === 'number' && Number.isFinite(patch.x)
            ? Math.round(patch.x)
            : note.x;
          const y = typeof patch.y === 'number' && Number.isFinite(patch.y)
            ? Math.round(patch.y)
            : note.y;
          if (text.trim() && text === note.text && x === note.x && y === note.y) return prev;
          const stickyNotes = text.trim()
            ? annotations.stickyNotes.map((item) =>
                item.id === noteId
                  ? {
                      ...item,
                      text,
                      x,
                      y,
                    }
                  : item,
              )
            : annotations.stickyNotes.filter((item) => item.id !== noteId);
          return {
            ...prev,
            canvasAnnotations: { ...annotations, stickyNotes },
          };
        },
        'Update sticky note',
      );
    },
    [commitState],
  );

  const handleDeleteCanvasStickyNote = useCallback(
    (noteId: string) => {
      commitState(
        (prev) => {
          const annotations = normalizeCanvasAnnotations(prev.canvasAnnotations, prev.stations);
          if (!annotations.stickyNotes.some((note) => note.id === noteId)) return prev;
          return {
            ...prev,
            canvasAnnotations: {
              ...annotations,
              stickyNotes: annotations.stickyNotes.filter((note) => note.id !== noteId),
            },
          };
        },
        'Delete sticky note',
      );
    },
    [commitState],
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
    [ui.selectedEdgeId, commitState, dispatchUi],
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
        'Detach file from station',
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
    [selectedStation, handleRemoveBinaryFileFromStation, handleAssignBinaryFileToStation],
  );

  const handleAddStationToCanvas = useCallback(
    (def: MarkdownDefinition, coords?: { x: number; y: number }) => {
      const newId = `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      const width = getInitialStationWidth(def.name);
      commitState(
        (prev) => {
          const lastStation = prev.stations[prev.stations.length - 1];
          const rawX = coords
            ? coords.x
            : lastStation
              ? lastStation.x + getStationWidth(lastStation) + 100
              : 48;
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
    [ui.snapToGridEnabled, commitState, dispatchUi],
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

  const handleAddStationAndConnect = useCallback(
    (sourceStationId: string, definitionId: string, coords: { x: number; y: number }) => {
      const def = state.definitions.find((d) => d.id === definitionId && d.kind === 'station');
      const source = state.stations.find((s) => s.id === sourceStationId);
      if (!def || !source) return;

      const stamp = Date.now().toString(36);
      const rand = Math.random().toString(36).slice(2, 5);
      const newStationId = `st-${stamp}-${rand}`;
      const newEdgeId = `edge-${stamp}-${rand}`;
      const width = getInitialStationWidth(def.name);
      const nextX = ui.snapToGridEnabled ? snapToGrid(coords.x) : Math.round(coords.x);
      const nextY = ui.snapToGridEnabled ? snapToGrid(coords.y) : Math.round(coords.y);

      const node: CanvasStation = {
        id: newStationId,
        definitionId: def.id,
        label: def.name,
        x: nextX,
        y: nextY,
        width,
        agentIds: [],
        skillIds: [],
      };
      const edge: PipelineEdge = {
        id: newEdgeId,
        sourceId: sourceStationId,
        targetId: newStationId,
      };

      commitState(
        (prev) => ({
          ...prev,
          stations: [...prev.stations, node],
          edges: [...prev.edges, edge],
        }),
        `Add & connect ${def.name}`,
      );
      dispatchUi({ type: 'SELECT_STATION', stationId: newStationId });
      showNotice(`Added ${def.name} connected from ${source.label}`);
    },
    [state.definitions, state.stations, ui.snapToGridEnabled, commitState, dispatchUi, showNotice],
  );

  const handlePasteSubgraph = useCallback(
    (pastedStations: CanvasStation[], pastedEdges: PipelineEdge[]) => {
      if (pastedStations.length === 0) return;
      commitState(
        (prev) => ({
          ...prev,
          stations: [...prev.stations, ...pastedStations],
          edges: [...prev.edges, ...pastedEdges],
        }),
        pastedStations.length === 1
          ? `Paste ${pastedStations[0].label}`
          : `Paste ${pastedStations.length} stations`,
      );
      dispatchUi({ type: 'SELECT_STATION', stationId: pastedStations[0].id });
      showNotice(
        pastedStations.length === 1
          ? `Pasted ${pastedStations[0].label}`
          : `Pasted ${pastedStations.length} stations${pastedEdges.length > 0 ? ` and ${pastedEdges.length} connection${pastedEdges.length === 1 ? '' : 's'}` : ''}`,
      );
    },
    [commitState, dispatchUi, showNotice],
  );

  const handleBeginStationDrag = useCallback(() => {
    setHistory((prev) => beginHistoryTransaction(prev, 'Move station'));
  }, [setHistory]);

  const handleMoveStation = useCallback(
    (stationId: string, x: number, y: number) => {
      setHistory((prev) => {
        const nextPresent: PipelineState = {
          ...prev.present,
          stations: prev.present.stations.map((s) => (s.id === stationId ? { ...s, x, y } : s)),
        };
        return updateHistoryTransaction(prev, nextPresent);
      });
    },
    [setHistory],
  );

  const handleEndStationDrag = useCallback(() => {
    setHistory((prev) => endHistoryTransaction(prev, 'Move station'));
  }, [setHistory]);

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
              workflow: {
                ...prev.workflow,
                workflowPolicyIds,
                workflowTemplateId: workflowPolicyIds[0] ?? null,
              },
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
      if (
        kind === 'workflow' &&
        state.definitions.some((def) => def.id === defId && def.mandatory)
      ) {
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
            const workflowPolicyIds = getWorkflowPolicyIds(
              prev.workflow,
              prev.definitions,
            ).filter((id) => id !== defId);
            return {
              ...prev,
              workflow: {
                ...prev.workflow,
                workflowPolicyIds,
                workflowTemplateId: workflowPolicyIds[0] ?? null,
              },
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
    [state.edges, commitState, dispatchUi],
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
        return Boolean(srv && !checkMcpServerHarnessCompatibility(srv, nextHarness).supported);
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
      setExportHarness,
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
      (prev) => {
        const stations: CanvasStation[] = [];
        return {
          ...prev,
          stations,
          edges: [],
          canvasAnnotations: pruneCanvasAnnotations(prev.canvasAnnotations, stations),
        };
      },
      'Clear canvas',
    );
    dispatchUi({ type: 'CLEAR_SELECTION' });
    showNotice('Cleared stations and connections from canvas (Ctrl+Z to undo)');
  }, [commitState, dispatchUi, showNotice]);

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
    [activeWorkflowHarness, commitState, dispatchUi, setExportHarness, showNotice],
  );

  return {
    handleUndo,
    handleRedo,
    handleBulkStations,
    handleDuplicateStation,
    handleNudgeStation,
    handleDeleteStation,
    handleCreateCanvasPhaseFrame,
    handleAddStationsToCanvasPhaseFrame,
    handleRenameCanvasPhaseFrame,
    handleRemoveStationsFromCanvasPhaseFrame,
    handleDeleteCanvasPhaseFrame,
    handleAddCanvasStickyNote,
    handleUpdateCanvasStickyNote,
    handleDeleteCanvasStickyNote,
    handleDeleteEdge,
    handleToggleWorkflowMcp,
    handleToggleWorkflowBinaryFile,
    handleAssignBinaryFileToStation,
    handleRemoveBinaryFileFromStation,
    handleToggleSelectedStationBinaryFile,
    handleAddStationToCanvas,
    handleDropNewStation,
    handleAddStationAndConnect,
    handlePasteSubgraph,
    handleBeginStationDrag,
    handleMoveStation,
    handleEndStationDrag,
    handleUpdateStation,
    handleAssignToStation,
    handleRemoveFromStation,
    handleToggleSelectedStationDefinition,
    handleAssignGlobal,
    handleRemoveGlobal,
    handleToggleGlobalAssignment,
    handleConnectStations,
    handleUpdateEdge,
    handleUpdateWorkflow,
    handleChangeWorkflowHarness,
    handleAutoLayout,
    handleClearCanvas,
    handleLoadPreset,
  };
}
