import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MobileBottomNav, TopBar, type WorkspaceView } from './components/TopBar';
import { LibrarySidebar } from './components/LibrarySidebar';
import { GlobalScopeBar } from './components/GlobalScopeBar';
import { PipelineCanvas } from './components/PipelineCanvas';
import { InspectorPanel } from './components/InspectorPanel';
import { DefinitionModal } from './components/DefinitionModal';
import { ExportModal } from './components/ExportModal';
import { NewWorkflowModal, type CreateWorkflowInput } from './components/NewWorkflowModal';
import { LibraryManagerView } from './components/LibraryManagerView';
import { WorkflowMarkdownView } from './components/WorkflowMarkdownView';
import { TemplatesView } from './components/TemplatesView';
import {
  createInitialPipelineState,
  PIPELINE_PRESETS,
  STARTER_DEFINITIONS,
  type PipelinePreset,
} from './data/starterLibrary';
import type {
  CanvasStation,
  DefinitionKind,
  ExportHarnessPreset,
  MarkdownDefinition,
  PipelineEdge,
  PipelineState,
  WorkflowConfig,
  WorkflowHarness,
} from './types/pipeline';
import {
  extractTagsFromMeta,
  normalizeTags,
  parseFrontmatter,
  parseMarkdownDefinition,
  slugify,
} from './utils/markdownParser';
import {
  getDefaultExportHarness,
  getWorkflowHarnessLabel,
  isDefinitionCompatibleWithHarness,
  validateDefinitionFrontmatter,
} from './utils/frontmatterValidator';
import { isValidHarnessPreset } from './utils/harnessPresets';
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
} from './utils/historyReducer';
import { lintPipeline, type LintDiagnostic } from './utils/pipelineLinter';
import {
  autoLayoutStations,
  generateWorkflowMarkdown,
} from './utils/workflowGenerator';

const STORAGE_KEY = 'pipespec_pipeline_state_v1';
const THEME_STORAGE_KEY = 'pipespec_theme';
const HARNESS_STORAGE_KEY = 'pipespec_export_harness';

function loadInitialHarness(): ExportHarnessPreset {
  try {
    const saved = localStorage.getItem(HARNESS_STORAGE_KEY);
    if (isValidHarnessPreset(saved)) {
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'generic';
}

function loadInitialTheme(): 'light' | 'dark' {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'dark' || saved === 'light') {
      if (typeof document !== 'undefined') {
        document.documentElement.classList.toggle('dark', saved === 'dark');
      }
      return saved;
    }
  } catch {
    // ignore storage errors
  }
  return 'light';
}

function loadSavedState(): PipelineState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialPipelineState();
    const parsed = JSON.parse(raw) as PipelineState;
    if (
      parsed &&
      parsed.workflow &&
      Array.isArray(parsed.definitions) &&
      Array.isArray(parsed.stations) &&
      Array.isArray(parsed.edges)
    ) {
      const starterMap = new Map(STARTER_DEFINITIONS.map((d) => [d.id, d]));
      const definitions = parsed.definitions.map((def) => {
        const starter = starterMap.get(def.id);

        // Migrate legacy cached demo skills/agents to valid OpenCode / GitHub frontmatter
        if (starter && (def.kind === 'skill' || def.kind === 'agent')) {
          const report = validateDefinitionFrontmatter(def.kind, def.content || '');
          const isLegacyStarter =
            (!report.opencode.valid && !report.githubClaude.valid) ||
            (def.content || '').includes('\ntype: agent\n') ||
            (def.content || '').includes('\ntype: skill\n') ||
            (def.kind === 'agent' &&
              def.name === starter.name &&
              !(def.content || '').includes('mode:') &&
              !(def.content || '').includes('permissionMode:')) ||
            (def.kind === 'skill' &&
              def.name === starter.name &&
              !(def.content || '').includes('license:') &&
              !(def.content || '').includes('compatibility:'));
          if (isLegacyStarter) {
            return {
              ...def,
              content: starter.content,
              description: starter.description,
              tags: [...starter.tags],
            };
          }
        }

        if (Array.isArray(def.tags) && def.tags.length > 0) {
          return { ...def, tags: normalizeTags(def.tags) };
        }
        const fromFm = extractTagsFromMeta(parseFrontmatter(def.content || '').meta);
        if (fromFm.length > 0) {
          return { ...def, tags: fromFm };
        }
        return { ...def, tags: starter ? [...starter.tags] : [] };
      });
      const targetHarness: WorkflowHarness =
        parsed.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';
      return {
        ...parsed,
        workflow: {
          ...parsed.workflow,
          targetHarness,
        },
        definitions,
      };
    }
  } catch {
    // fallback to starter state
  }
  return createInitialPipelineState();
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(loadInitialTheme);
  const [exportHarness, setExportHarness] = useState<ExportHarnessPreset>(loadInitialHarness);
  const [history, setHistory] = useState<HistoryState<PipelineState>>(() =>
    createHistoryState(loadSavedState()),
  );
  const state = history.present;

  const [activeView, setActiveView] = useState<WorkspaceView>('editor');
  const [selectedStationId, setSelectedStationId] = useState<string | null>(
    () => state.stations[0]?.id ?? null,
  );
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<'library' | 'inspector' | null>(null);
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [highlightedStationId, setHighlightedStationId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    stationId?: string;
    edgeId?: string;
    nonce: number;
  } | null>(null);
  const [zoomCommand, setZoomCommand] = useState<{
    kind: 'in' | 'out' | 'fit';
    nonce: number;
  } | null>(null);
  const [modalState, setModalState] = useState<{
    open: boolean;
    definition: MarkdownDefinition | null;
    defaultKind: DefinitionKind;
  }>({ open: false, definition: null, defaultKind: 'station' });
  const [newWorkflowModal, setNewWorkflowModal] = useState<{
    open: boolean;
    initialHarness: WorkflowHarness;
    initialPresetId: string | 'blank';
  }>({ open: false, initialHarness: 'opencode', initialPresetId: 'blank' });
  const [notice, setNotice] = useState<string | null>(null);
  const [draggingDefinition, setDraggingDefinition] = useState<MarkdownDefinition | null>(null);
  const [touchDrag, setTouchDrag] = useState<{
    def: MarkdownDefinition;
    x: number;
    y: number;
    hoverStationId: string | null;
    hoverGlobal: boolean;
  } | null>(null);

  const nudgeCommitTimerRef = useRef<number | null>(null);
  const highlightTimerRef = useRef<number | null>(null);

  const activeWorkflowHarness: WorkflowHarness =
    state.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';

  const selectedStation = useMemo(
    () => state.stations.find((s) => s.id === selectedStationId) || null,
    [state.stations, selectedStationId],
  );

  const lintReport = useMemo(() => lintPipeline(state), [state]);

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

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // ignore storage quota failures
    }
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(HARNESS_STORAGE_KEY, exportHarness);
    } catch {
      // ignore storage quota failures
    }
  }, [exportHarness]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // ignore storage quota failures
    }
  }, [state]);

  const showNotice = useCallback((message: string) => {
    setNotice(message);
    window.setTimeout(() => {
      setNotice((curr) => (curr === message ? null : curr));
    }, 3200);
  }, []);

  const handleUndo = useCallback(() => {
    if (nudgeCommitTimerRef.current) {
      window.clearTimeout(nudgeCommitTimerRef.current);
      nudgeCommitTimerRef.current = null;
    }
    setHistory((prev) => {
      const { history: nextHistory, undoneLabel } = undoHistory(prev);
      if (undoneLabel) {
        const restored = nextHistory.present;
        setSelectedStationId((curr) =>
          curr && restored.stations.some((s) => s.id === curr) ? curr : null,
        );
        setSelectedEdgeId((curr) =>
          curr && restored.edges.some((e) => e.id === curr) ? curr : null,
        );
        showNotice(`Undid: ${undoneLabel}`);
      }
      return nextHistory;
    });
  }, [showNotice]);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      const { history: nextHistory, redoneLabel } = redoHistory(prev);
      if (redoneLabel) {
        const restored = nextHistory.present;
        setSelectedStationId((curr) =>
          curr && restored.stations.some((s) => s.id === curr) ? curr : null,
        );
        setSelectedEdgeId((curr) =>
          curr && restored.edges.some((e) => e.id === curr) ? curr : null,
        );
        showNotice(`Redid: ${redoneLabel}`);
      }
      return nextHistory;
    });
  }, [showNotice]);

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
      setSelectedStationId(newId);
      setSelectedEdgeId(null);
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
      if (selectedStationId === stationId) {
        setSelectedStationId(null);
      }
      if (target) {
        showNotice(`Removed ${target.label} (Ctrl+Z to undo)`);
      }
    },
    [state.stations, selectedStationId, commitState, showNotice],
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
      if (selectedEdgeId === edgeId) {
        setSelectedEdgeId(null);
      }
    },
    [selectedEdgeId, commitState],
  );

  // Scoped Editor & History keyboard shortcuts (ignored when typing or inside modals)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (exportOpen || modalState.open || newWorkflowModal.open) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const isMod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      // Undo / Redo across workspace
      if (isMod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((isMod && key === 'z' && e.shiftKey) || (isMod && key === 'y')) {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (activeView !== 'editor') return;

      // Duplicate selected station
      if (isMod && key === 'd' && selectedStationId) {
        e.preventDefault();
        handleDuplicateStation(selectedStationId);
        return;
      }

      // Delete selected station or edge
      if ((e.key === 'Delete' || e.key === 'Backspace') && !isMod) {
        if (selectedEdgeId) {
          e.preventDefault();
          handleDeleteEdge(selectedEdgeId);
          showNotice('Removed connection (Ctrl+Z to undo)');
          return;
        }
        if (selectedStationId) {
          e.preventDefault();
          handleDeleteStation(selectedStationId);
          return;
        }
      }

      // Arrow key station nudging
      if (
        selectedStationId &&
        !isMod &&
        (e.key === 'ArrowUp' ||
          e.key === 'ArrowDown' ||
          e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 24 : 8;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        handleNudgeStation(selectedStationId, dx, dy);
        return;
      }

      // Viewport zoom / fit
      if (!isMod && !e.altKey) {
        if (e.key === '=' || e.key === '+') {
          e.preventDefault();
          setZoomCommand({ kind: 'in', nonce: Date.now() });
          return;
        }
        if (e.key === '-') {
          e.preventDefault();
          setZoomCommand({ kind: 'out', nonce: Date.now() });
          return;
        }
        if (e.key === '0' || key === 'f') {
          e.preventDefault();
          setZoomCommand({ kind: 'fit', nonce: Date.now() });
          return;
        }
        if (e.key === '?') {
          e.preventDefault();
          setDiagnosticsOpen(false);
          setShortcutsOpen((prev) => !prev);
          return;
        }
        if (e.key === 'Escape') {
          if (shortcutsOpen) {
            setShortcutsOpen(false);
          } else if (diagnosticsOpen) {
            setDiagnosticsOpen(false);
          } else {
            setSelectedStationId(null);
            setSelectedEdgeId(null);
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeView,
    exportOpen,
    modalState.open,
    newWorkflowModal.open,
    selectedEdgeId,
    selectedStationId,
    shortcutsOpen,
    diagnosticsOpen,
    handleUndo,
    handleRedo,
    handleDuplicateStation,
    handleDeleteEdge,
    handleDeleteStation,
    handleNudgeStation,
    showNotice,
  ]);

  const generatedMarkdown = useMemo(
    () => generateWorkflowMarkdown(state, { harness: exportHarness }),
    [state, exportHarness],
  );

  // Handlers
  const handleUploadFiles = async (
    files: FileList | File[],
    forcedKind: DefinitionKind,
  ) => {
    const list = Array.from(files);
    const imported: MarkdownDefinition[] = [];
    let validationIssueCount = 0;

    for (const file of list) {
      try {
        const text = await file.text();
        if (!text.trim()) continue;
        const parsed = parseMarkdownDefinition(file.name, text, forcedKind, undefined, forcedKind);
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
      imported.length === 1 ? `Upload ${imported[0].name}` : `Upload ${imported.length} files`,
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
  };

  const handleSaveDefinition = (def: MarkdownDefinition, isNew: boolean) => {
    commitState(
      (prev) => {
        const definitions = isNew
          ? [def, ...prev.definitions]
          : prev.definitions.map((d) => (d.id === def.id ? def : d));
        return { ...prev, definitions };
      },
      isNew ? `Add ${def.name}` : `Edit ${def.name}`,
    );
    setModalState({ open: false, definition: null, defaultKind: 'station' });
    showNotice(isNew ? `Added ${def.name} to library` : `Updated ${def.name}`);
  };

  const handleDeleteDefinition = (defId: string) => {
    const targetDef = state.definitions.find((d) => d.id === defId);
    commitState(
      (prev) => {
        const remainingStationIds = new Set(
          prev.stations.filter((s) => s.definitionId !== defId).map((s) => s.id),
        );
        return {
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
            (e) => remainingStationIds.has(e.sourceId) && remainingStationIds.has(e.targetId),
          ),
        };
      },
      targetDef ? `Delete ${targetDef.name}` : 'Delete definition',
    );
    setModalState({ open: false, definition: null, defaultKind: 'station' });
    showNotice('Deleted markdown definition from library');
  };

  // Pointer-based touch drag-and-drop so mobile/tablet users can drag skills/agents onto stations
  const handleStartTouchDrag = (def: MarkdownDefinition, clientX: number, clientY: number) => {
    setActiveDrawer(null);
    setDraggingDefinition(def);
    setTouchDrag({
      def,
      x: clientX,
      y: clientY,
      hoverStationId: null,
      hoverGlobal: false,
    });
  };

  useEffect(() => {
    if (!touchDrag) return;

    const handleMove = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const stationEl = el?.closest('[data-station-id]') as HTMLElement | null;
      const globalEl = el?.closest('[data-testid="global-workflow-scope"]') as HTMLElement | null;
      setTouchDrag((prev) =>
        prev
          ? {
              ...prev,
              x: e.clientX,
              y: e.clientY,
              hoverStationId: stationEl?.dataset.stationId || null,
              hoverGlobal: Boolean(globalEl),
            }
          : null,
      );
    };

    const handleUp = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const stationEl = el?.closest('[data-station-id]') as HTMLElement | null;
      const globalEl = el?.closest('[data-testid="global-workflow-scope"]') as HTMLElement | null;
      const canvasEl = el?.closest('[data-testid="pipeline-canvas"]') as HTMLElement | null;
      const def = touchDrag.def;

      if (stationEl?.dataset.stationId && (def.kind === 'agent' || def.kind === 'skill')) {
        handleAssignToStation(stationEl.dataset.stationId, def.id, def.kind);
        setSelectedStationId(stationEl.dataset.stationId);
      } else if (globalEl && (def.kind === 'agent' || def.kind === 'skill' || def.kind === 'workflow')) {
        handleAssignGlobal(def.id, def.kind);
      } else if (canvasEl && def.kind === 'station') {
        handleAddStationToCanvas(def);
      }

      setTouchDrag(null);
      setDraggingDefinition(null);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [touchDrag]);

  const handleAddStationToCanvas = (
    def: MarkdownDefinition,
    coords?: { x: number; y: number },
  ) => {
    const newId = `st-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    commitState(
      (prev) => {
        const lastStation = prev.stations[prev.stations.length - 1];
        const nextX = coords ? coords.x : lastStation ? lastStation.x + 320 : 64;
        const nextY = coords ? coords.y : lastStation ? lastStation.y : 120;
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
    setSelectedStationId(newId);
    setSelectedEdgeId(null);
  };

  const handleDropNewStation = (definitionId: string, x: number, y: number) => {
    const def = state.definitions.find((d) => d.id === definitionId);
    if (def && def.kind === 'station') {
      handleAddStationToCanvas(def, { x, y });
    }
  };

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

  const handleUpdateStation = (
    stationId: string,
    patch: Partial<CanvasStation>,
  ) => {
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
  };

  const handleAssignToStation = (
    stationId: string,
    defId: string,
    kind: 'agent' | 'skill',
  ) => {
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
  };

  const handleRemoveFromStation = (
    stationId: string,
    defId: string,
    kind: 'agent' | 'skill',
  ) => {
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
  };

  const handleAssignGlobal = (defId: string, kind: DefinitionKind) => {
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
  };

  const handleRemoveGlobal = (defId: string, kind: DefinitionKind) => {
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
  };

  const handleToggleGlobalAssignment = (def: MarkdownDefinition) => {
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
  };

  const handleConnectStations = (sourceId: string, targetId: string) => {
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
    setSelectedEdgeId(newEdge.id);
    setSelectedStationId(null);
  };

  const handleUpdateEdge = (edgeId: string, patch: Partial<PipelineEdge>) => {
    commitState(
      (prev) => ({
        ...prev,
        edges: prev.edges.map((e) => (e.id === edgeId ? { ...e, ...patch } : e)),
      }),
      'Update connection',
    );
  };

  const handleUpdateWorkflow = (patch: Partial<WorkflowConfig>) => {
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
  };

  const handleChangeWorkflowHarness = (nextHarness: WorkflowHarness) => {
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
    showNotice(
      removedCount > 0
        ? `Switched workflow to ${getWorkflowHarnessLabel(nextHarness)} (${removedCount} incompatible assignment${removedCount === 1 ? '' : 's'} removed)`
        : `Switched workflow target to ${getWorkflowHarnessLabel(nextHarness)}`,
    );
  };

  const handleCreateNewWorkflow = (input: CreateWorkflowInput) => {
    const label = getWorkflowHarnessLabel(input.targetHarness);
    let nextFirstStationId: string | null = null;

    if (input.presetId === 'blank') {
      commitState(
        (prev) => {
          const starterById = new Map(STARTER_DEFINITIONS.map((d) => [d.id, d]));
          const existingIds = new Set(prev.definitions.map((d) => d.id));
          const mergedDefinitions = [
            ...prev.definitions,
            ...STARTER_DEFINITIONS.filter((d) => !existingIds.has(d.id)).map((d) => ({
              ...starterById.get(d.id)!,
              tags: [...d.tags],
            })),
          ];
          return {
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
              workflowTemplateId: null,
              inlineDefinitions: false,
            },
            definitions: mergedDefinitions,
            stations: [],
            edges: [],
          };
        },
        `New ${label} workflow`,
      );
    } else {
      const preset = PIPELINE_PRESETS.find((p) => p.id === input.presetId) || PIPELINE_PRESETS[0];
      const built = preset.build(input.targetHarness);
      nextFirstStationId = built.stations[0]?.id ?? null;

      commitState(
        (prev) => {
          const builtIds = new Set(built.definitions.map((d) => d.id));
          const customDefs = prev.definitions.filter((d) => !builtIds.has(d.id));
          return {
            ...built,
            workflow: {
              ...built.workflow,
              title: input.title,
              slug: slugify(input.title),
              description: input.description || built.workflow.description,
              targetHarness: input.targetHarness,
            },
            definitions: [...customDefs, ...built.definitions],
          };
        },
        `New ${label} workflow`,
      );
    }

    setExportHarness(getDefaultExportHarness(input.targetHarness));
    setSelectedStationId(nextFirstStationId);
    setSelectedEdgeId(null);
    setNewWorkflowModal((prev) => ({ ...prev, open: false }));
    setActiveView('editor');
    showNotice(`Created ${label} workflow: ${input.title}`);
  };

  const handleAutoLayout = () => {
    commitState(
      (prev) => ({
        ...prev,
        stations: autoLayoutStations(prev.stations, prev.edges),
      }),
      'Auto-layout stations',
    );
  };

  const handleClearCanvas = () => {
    commitState(
      (prev) => ({
        ...prev,
        stations: [],
        edges: [],
      }),
      'Clear canvas',
    );
    setSelectedStationId(null);
    setSelectedEdgeId(null);
    showNotice('Cleared stations and connections from canvas (Ctrl+Z to undo)');
  };

  const handleLoadPreset = (
    preset: PipelinePreset,
    targetHarness: WorkflowHarness = activeWorkflowHarness,
  ) => {
    const next = preset.build(targetHarness);
    commitState(
      (prev) => {
        const builtIds = new Set(next.definitions.map((d) => d.id));
        const customDefs = prev.definitions.filter((d) => !builtIds.has(d.id));
        return {
          ...next,
          definitions: [...customDefs, ...next.definitions],
        };
      },
      `Load ${preset.name} (${getWorkflowHarnessLabel(targetHarness)})`,
    );
    setExportHarness(getDefaultExportHarness(targetHarness));
    setSelectedStationId(next.stations[0]?.id ?? null);
    setSelectedEdgeId(null);
    setActiveView('editor');
    showNotice(`Loaded ${preset.name} for ${getWorkflowHarnessLabel(targetHarness)}`);
  };

  const handleImportPipelineJson = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (parsed.workflow && Array.isArray(parsed.stations) && Array.isArray(parsed.edges)) {
        const importedHarness: WorkflowHarness =
          parsed.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';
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
        setSelectedStationId(parsed.stations[0]?.id ?? null);
        setSelectedEdgeId(null);
        setActiveView('editor');
        showNotice(`Restored pipeline from ${file.name}`);
      } else {
        showNotice('Invalid pipeline.json structure.');
      }
    } catch {
      showNotice('Could not parse JSON file.');
    }
  };

  const handleFocusLintTarget = (diagnostic: LintDiagnostic) => {
    setDiagnosticsOpen(false);
    setShortcutsOpen(false);

    if (diagnostic.target.kind === 'station') {
      const { stationId } = diagnostic.target;
      setActiveView('editor');
      setSelectedStationId(stationId);
      setSelectedEdgeId(null);
      setFocusRequest({ stationId, nonce: Date.now() });
      setHighlightedStationId(stationId);
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
      highlightTimerRef.current = window.setTimeout(() => {
        setHighlightedStationId((curr) => (curr === stationId ? null : curr));
      }, 1700);
      return;
    }

    if (diagnostic.target.kind === 'edge') {
      const { edgeId } = diagnostic.target;
      setActiveView('editor');
      setSelectedEdgeId(edgeId);
      setSelectedStationId(null);
      setFocusRequest({ edgeId, nonce: Date.now() });
      return;
    }

    if (diagnostic.target.kind === 'definition') {
      const { definitionId } = diagnostic.target;
      const def = state.definitions.find((d) => d.id === definitionId);
      if (def) {
        setModalState({ open: true, definition: def, defaultKind: def.kind });
      }
      return;
    }

    setActiveView('editor');
    setSelectedStationId(null);
    setSelectedEdgeId(null);
    setActiveDrawer('inspector');
  };

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <TopBar
        activeView={activeView}
        isDark={theme === 'dark'}
        onToggleTheme={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
        onSelectView={(view) => {
          setActiveView(view);
          setActiveDrawer(null);
        }}
        onOpenExport={() => setExportOpen(true)}
      />

      {activeView === 'editor' && (
        <div className="flex-1 min-h-0 flex overflow-hidden relative">
          {/* Desktop Library Sidebar (xl+) */}
          <div className="hidden xl:flex h-full shrink-0">
            <LibrarySidebar
              definitions={state.definitions}
              targetHarness={activeWorkflowHarness}
              globalAgentIds={state.workflow.globalAgentIds}
              globalSkillIds={state.workflow.globalSkillIds}
              workflowTemplateId={state.workflow.workflowTemplateId}
              onUploadFiles={handleUploadFiles}
              onCreateNew={(inferredKind) =>
                setModalState({ open: true, definition: null, defaultKind: inferredKind })
              }
              onEditDefinition={(definition) =>
                setModalState({ open: true, definition, defaultKind: definition.kind })
              }
              onAddStationToCanvas={(def) => handleAddStationToCanvas(def)}
              onToggleGlobalAssignment={handleToggleGlobalAssignment}
              onDragStartDefinition={setDraggingDefinition}
              onDragEndDefinition={() => setDraggingDefinition(null)}
              onStartTouchDrag={handleStartTouchDrag}
            />
          </div>

          <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
            <GlobalScopeBar
              workflowTitle={state.workflow.title}
              targetHarness={activeWorkflowHarness}
              definitions={state.definitions}
              globalAgentIds={state.workflow.globalAgentIds}
              globalSkillIds={state.workflow.globalSkillIds}
              workflowTemplateId={state.workflow.workflowTemplateId}
              draggingDefinition={draggingDefinition}
              isTouchDropTarget={Boolean(touchDrag?.hoverGlobal)}
              onDragEndDefinition={() => setDraggingDefinition(null)}
              onAssignGlobal={handleAssignGlobal}
              onRemoveGlobal={handleRemoveGlobal}
              onSelectWorkflowSettings={() => {
                setSelectedStationId(null);
                setSelectedEdgeId(null);
                setActiveDrawer('inspector');
              }}
              onOpenNewWorkflow={() =>
                setNewWorkflowModal({
                  open: true,
                  initialHarness: activeWorkflowHarness,
                  initialPresetId: 'blank',
                })
              }
            />

            <PipelineCanvas
              stations={state.stations}
              edges={state.edges}
              definitions={state.definitions}
              selectedStationId={selectedStationId}
              selectedEdgeId={selectedEdgeId}
              draggingDefinition={draggingDefinition}
              touchDropTargetStationId={touchDrag?.hoverStationId || null}
              onDragEndDefinition={() => setDraggingDefinition(null)}
              onSelectStation={setSelectedStationId}
              onSelectEdge={setSelectedEdgeId}
              onBeginStationDrag={handleBeginStationDrag}
              onMoveStation={handleMoveStation}
              onEndStationDrag={handleEndStationDrag}
              onDropNewStation={handleDropNewStation}
              onAssignToStation={handleAssignToStation}
              onRemoveFromStation={handleRemoveFromStation}
              onConnectStations={handleConnectStations}
              onDeleteStation={handleDeleteStation}
              onAutoLayout={handleAutoLayout}
              onClearCanvas={handleClearCanvas}
              onLoadStarterTemplate={() =>
                handleLoadPreset(PIPELINE_PRESETS[0], activeWorkflowHarness)
              }
              onOpenLibraryDrawer={() => setActiveDrawer('library')}
              onOpenInspectorDrawer={() => setActiveDrawer('inspector')}
              isDark={theme === 'dark'}
              canUndo={historyCanUndo}
              canRedo={historyCanRedo}
              undoLabel={undoLabel}
              redoLabel={redoLabel}
              onUndo={handleUndo}
              onRedo={handleRedo}
              lintReport={lintReport}
              onFocusLintTarget={handleFocusLintTarget}
              highlightedStationId={highlightedStationId}
              focusRequest={focusRequest}
              zoomCommand={zoomCommand}
              diagnosticsOpen={diagnosticsOpen}
              onToggleDiagnostics={(next) => {
                setShortcutsOpen(false);
                setDiagnosticsOpen((prev) => (typeof next === 'boolean' ? next : !prev));
              }}
              shortcutsOpen={shortcutsOpen}
              onToggleShortcuts={(next) => {
                setDiagnosticsOpen(false);
                setShortcutsOpen((prev) => (typeof next === 'boolean' ? next : !prev));
              }}
            />
          </main>

          {/* Desktop Inspector Panel (xl+) */}
          <div className="hidden xl:flex h-full shrink-0">
            <InspectorPanel
              workflow={state.workflow}
              stations={state.stations}
              edges={state.edges}
              definitions={state.definitions}
              selectedStationId={selectedStationId}
              selectedEdgeId={selectedEdgeId}
              generatedMarkdown={generatedMarkdown}
              onUpdateWorkflow={handleUpdateWorkflow}
              onChangeWorkflowHarness={handleChangeWorkflowHarness}
              onUpdateStation={handleUpdateStation}
              onDuplicateStation={handleDuplicateStation}
              onDeleteStation={handleDeleteStation}
              onConnectStations={handleConnectStations}
              onUpdateEdge={handleUpdateEdge}
              onDeleteEdge={handleDeleteEdge}
              onEditDefinition={(definition) =>
                setModalState({ open: true, definition, defaultKind: definition.kind })
              }
            />
          </div>

          {/* Mobile & Tablet Slide-Over Drawers (< xl) */}
          {activeDrawer && (
            <div
              className="xl:hidden fixed inset-0 z-40 bg-slate-900/40 dark:bg-slate-950/70 flex"
              onClick={() => setActiveDrawer(null)}
            >
              {activeDrawer === 'library' && (
                <div
                  className="w-[88vw] max-w-sm h-full bg-white dark:bg-slate-900 shadow-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <LibrarySidebar
                    definitions={state.definitions}
                    targetHarness={activeWorkflowHarness}
                    globalAgentIds={state.workflow.globalAgentIds}
                    globalSkillIds={state.workflow.globalSkillIds}
                    workflowTemplateId={state.workflow.workflowTemplateId}
                    selectedStationLabel={selectedStation?.label || null}
                    onAssignToSelectedStation={(def) => {
                      if (selectedStation && (def.kind === 'agent' || def.kind === 'skill')) {
                        handleAssignToStation(selectedStation.id, def.id, def.kind);
                      }
                    }}
                    onCloseDrawer={() => setActiveDrawer(null)}
                    onUploadFiles={handleUploadFiles}
                    onCreateNew={(inferredKind) => {
                      setActiveDrawer(null);
                      setModalState({ open: true, definition: null, defaultKind: inferredKind });
                    }}
                    onEditDefinition={(definition) => {
                      setActiveDrawer(null);
                      setModalState({ open: true, definition, defaultKind: definition.kind });
                    }}
                    onAddStationToCanvas={(def) => {
                      handleAddStationToCanvas(def);
                      setActiveDrawer(null);
                    }}
                    onToggleGlobalAssignment={handleToggleGlobalAssignment}
                    onDragStartDefinition={setDraggingDefinition}
                    onDragEndDefinition={() => setDraggingDefinition(null)}
                    onStartTouchDrag={handleStartTouchDrag}
                  />
                </div>
              )}

              {activeDrawer === 'inspector' && (
                <div
                  className="ml-auto w-[92vw] max-w-md h-full bg-white dark:bg-slate-900 shadow-xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <InspectorPanel
                    workflow={state.workflow}
                    stations={state.stations}
                    edges={state.edges}
                    definitions={state.definitions}
                    selectedStationId={selectedStationId}
                    selectedEdgeId={selectedEdgeId}
                    generatedMarkdown={generatedMarkdown}
                    onUpdateWorkflow={handleUpdateWorkflow}
                    onChangeWorkflowHarness={handleChangeWorkflowHarness}
                    onUpdateStation={handleUpdateStation}
                    onDuplicateStation={(id) => {
                      handleDuplicateStation(id);
                      setActiveDrawer(null);
                    }}
                    onDeleteStation={(id) => {
                      handleDeleteStation(id);
                      setActiveDrawer(null);
                    }}
                    onConnectStations={handleConnectStations}
                    onUpdateEdge={handleUpdateEdge}
                    onDeleteEdge={(id) => {
                      handleDeleteEdge(id);
                      setActiveDrawer(null);
                    }}
                    onEditDefinition={(definition) => {
                      setActiveDrawer(null);
                      setModalState({ open: true, definition, defaultKind: definition.kind });
                    }}
                    onCloseDrawer={() => setActiveDrawer(null)}
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeView === 'markdown' && (
        <WorkflowMarkdownView
          workflow={state.workflow}
          harness={exportHarness}
          onChangeHarness={setExportHarness}
          generatedMarkdown={generatedMarkdown}
          stationCount={state.stations.length}
          edgeCount={state.edges.length}
          onUpdateWorkflow={handleUpdateWorkflow}
          onOpenExport={() => setExportOpen(true)}
        />
      )}

      {activeView === 'library' && (
        <LibraryManagerView
          definitions={state.definitions}
          activeWorkflowHarness={activeWorkflowHarness}
          onUploadFiles={handleUploadFiles}
          onCreateNew={(inferredKind) =>
            setModalState({ open: true, definition: null, defaultKind: inferredKind })
          }
          onEditDefinition={(definition) =>
            setModalState({ open: true, definition, defaultKind: definition.kind })
          }
          onDeleteDefinition={handleDeleteDefinition}
        />
      )}

      {activeView === 'templates' && (
        <TemplatesView
          activeHarness={activeWorkflowHarness}
          onLoadPreset={handleLoadPreset}
          onOpenNewWorkflow={(initialPresetId = 'blank', initialHarness = activeWorkflowHarness) =>
            setNewWorkflowModal({
              open: true,
              initialHarness,
              initialPresetId,
            })
          }
          onImportPipelineJson={handleImportPipelineJson}
        />
      )}

      <MobileBottomNav
        activeView={activeView}
        onSelectView={(view) => {
          setActiveView(view);
          setActiveDrawer(null);
        }}
      />

      {/* New Workflow Creation Modal */}
      {newWorkflowModal.open && (
        <NewWorkflowModal
          definitions={state.definitions}
          initialHarness={newWorkflowModal.initialHarness}
          initialPresetId={newWorkflowModal.initialPresetId}
          onCreate={handleCreateNewWorkflow}
          onClose={() => setNewWorkflowModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      {/* Definition Author/Edit Modal */}
      {modalState.open && (
        <DefinitionModal
          initialDefinition={modalState.definition}
          defaultKind={modalState.defaultKind}
          workflowHarness={activeWorkflowHarness}
          onSave={handleSaveDefinition}
          onDelete={handleDeleteDefinition}
          onClose={() =>
            setModalState({ open: false, definition: null, defaultKind: 'station' })
          }
        />
      )}

      {/* Export Bundle Modal */}
      {exportOpen && (
        <ExportModal
          state={state}
          harness={exportHarness}
          onChangeHarness={setExportHarness}
          onToggleInlineDefinitions={(inline) =>
            handleUpdateWorkflow({ inlineDefinitions: inline })
          }
          onReviewDefinition={(definitionId) => {
            const def = state.definitions.find((d) => d.id === definitionId);
            setExportOpen(false);
            if (def) {
              setModalState({ open: true, definition: def, defaultKind: def.kind });
            }
          }}
          onClose={() => setExportOpen(false)}
        />
      )}

      {/* Touch drag preview ghost */}
      {touchDrag && (
        <div
          style={{
            transform: `translate(${touchDrag.x + 12}px, ${touchDrag.y - 20}px)`,
          }}
          className="fixed top-0 left-0 z-50 pointer-events-none px-3 py-1.5 rounded-md bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-white dark:text-slate-100 text-xs font-semibold shadow-lg"
        >
          {touchDrag.def.name}
        </div>
      )}

      {/* Quiet transient feedback toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-16 md:bottom-5 right-4 md:right-5 z-50 px-3.5 py-2 bg-slate-900 dark:bg-slate-800 dark:border dark:border-slate-700 text-white dark:text-slate-100 text-xs font-medium rounded-md shadow-lg max-w-[calc(100vw-2rem)]"
        >
          {notice}
        </div>
      )}
    </div>
  );
}
