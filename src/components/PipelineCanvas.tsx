import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeftOpen, PanelRightOpen } from 'lucide-react';
import type {
  BinaryFileAsset,
  CanvasAnnotations,
  CanvasStickyNote,
  CanvasStation,
  DefinitionKind,
  MarkdownDefinition,
  PipelineEdge,
  PipelineState,
} from '../types/pipeline';
import type { LintDiagnostic, PipelineLintReport } from '../utils/pipelineLinter';
import { findArtifactDependencies, findArtifactMatches, normalizeArtifactName } from '../utils/artifactContracts';
import { computeTopologicalStages, snapToGrid } from '../utils/workflowGenerator';
import { hasNativeFileDrag } from '../utils/droppedBinaryFiles';
import { DiagnosticsPopover } from './DiagnosticsPopover';
import { ShortcutsPopover } from './ShortcutsPopover';
import {
  DEFAULT_STATION_HEIGHT,
  PORT_OFFSET_Y,
  STATION_CARD_WIDTH,
  getStationWidth,
  translateStationPositions,
  type StationPosition,
  type WireDragState,
} from '../features/canvas/canvasGeometry';
import {
  CanvasEdgeLabels,
  CanvasEdgePaths,
  CanvasArtifactDependencies,
} from '../features/canvas/CanvasEdgeLayer';
import { StationNodeCard } from '../features/canvas/StationNodeCard';
import { CanvasToolbar } from '../features/canvas/CanvasToolbar';
import { CanvasContextMenu, type CanvasMenuItem } from '../features/canvas/CanvasContextMenu';
import { CanvasMinimap } from '../features/canvas/CanvasMinimap';
import { QuickAddStationPopover } from '../features/canvas/QuickAddStationPopover';
import { computeAlignmentSnap, type AlignmentGuide } from '../features/canvas/alignmentGuides';
import {
  buildClipboardPayload,
  materializePastedSubgraph,
  type CanvasClipboardPayload,
} from '../features/canvas/canvasClipboard';
import { useCanvasViewport } from '../features/canvas/useCanvasViewport';
import { useCanvasMarquee } from '../features/canvas/useCanvasMarquee';
import {
  CanvasPhaseFrameCard,
  CanvasStickyNoteCard,
  getCanvasPhaseFrameBounds,
} from '../features/canvas/CanvasAnnotationsLayer';

export { STATION_CARD_WIDTH };

interface PipelineCanvasProps {
  workflowId: string;
  pipelineState?: PipelineState;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  canvasAnnotations?: CanvasAnnotations;
  definitions: MarkdownDefinition[];
  binaryFiles?: BinaryFileAsset[];
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  onMultiSelectionChange?: (stationIds: string[]) => void;
  onSelectStation: (stationId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onMoveStation: (stationId: string, x: number, y: number) => void;
  onResizeStation: (stationId: string, width: number) => void;
  onRenameStation?: (stationId: string, label: string) => void;
  onDropNewStation: (definitionId: string, x: number, y: number) => void;
  onAddStationAndConnect?: (
    sourceStationId: string,
    definitionId: string,
    coords: { x: number; y: number },
  ) => void;
  onPasteSubgraph?: (stations: CanvasStation[], edges: PipelineEdge[]) => void;
  onCreateNewStationTemplate?: () => void;
  onShowNotice?: (message: string) => void;
  onAssignToStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onRemoveFromStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onAssignBinaryFileToStation?: (stationId: string, fileId: string) => void;
  onRemoveBinaryFileFromStation?: (stationId: string, fileId: string) => void;
  onAssignBinaryFileToWorkflow?: (fileId: string) => void;
  onDropBinaryFiles?: (files: File[], stationId: string | null) => void;
  onConnectStations: (sourceId: string, targetId: string) => void;
  onDeleteStation: (stationId: string) => void;
  onCreateCanvasPhaseFrame?: (stationIds: string[]) => string | undefined;
  onAddStationsToCanvasPhaseFrame?: (frameId: string, stationIds: string[]) => void;
  onRenameCanvasPhaseFrame?: (frameId: string, label: string) => void;
  onRemoveStationsFromCanvasPhaseFrame?: (frameId: string, stationIds: string[]) => void;
  onDeleteCanvasPhaseFrame?: (frameId: string) => void;
  onAddCanvasStickyNote?: (x: number, y: number) => string | undefined;
  onUpdateCanvasStickyNote?: (
    noteId: string,
    patch: Partial<Pick<CanvasStickyNote, 'text' | 'x' | 'y'>>,
  ) => void;
  onDeleteCanvasStickyNote?: (noteId: string) => void;
  onDuplicateStation: (stationId: string) => void;
  onEditStationDefinition: (definition: MarkdownDefinition) => void;
  onDeleteEdge: (edgeId: string) => void;
  onOpenLibrary: () => void;
  onOpenInspector: () => void;
  onAutoLayout: () => void;
  onLoadStarterTemplate: () => void;
  onOpenLibraryDrawer?: () => void;
  onOpenInspectorDrawer?: () => void;
  draggingDefinition?: MarkdownDefinition | null;
  touchDropTargetStationId?: string | null;
  onDragEndDefinition?: () => void;
  isDark?: boolean;
  onBeginStationDrag?: () => void;
  onEndStationDrag?: () => void;
  canUndo?: boolean;
  canRedo?: boolean;
  undoLabel?: string | null;
  redoLabel?: string | null;
  onUndo?: () => void;
  onRedo?: () => void;
  lintReport: PipelineLintReport;
  onFocusLintTarget: (diagnostic: LintDiagnostic) => void;
  highlightedStationId?: string | null;
  focusRequest?: { stationId?: string; edgeId?: string; nonce: number } | null;
  zoomCommand?: { kind: 'in' | 'out' | 'fit'; nonce: number } | null;
  diagnosticsOpen: boolean;
  onToggleDiagnostics: (open?: boolean) => void;
  shortcutsOpen: boolean;
  onToggleShortcuts: (open?: boolean) => void;
  snapToGridEnabled?: boolean;
  onToggleSnapToGrid?: () => void;
  defaultShowMinimap?: boolean;
  defaultShowArtifactLinks?: boolean;
  defaultExpandStationIo?: boolean;
  leftSidebarCollapsed?: boolean;
  rightSidebarCollapsed?: boolean;
  onExpandLeftSidebar?: () => void;
  onExpandRightSidebar?: () => void;
}

interface NodeDragState {
  positions: StationPosition[];
  pointerStartX: number;
  pointerStartY: number;
  originX: number;
  originY: number;
  currentX: number;
  currentY: number;
}

export function PipelineCanvas({
  workflowId,
  pipelineState,
  stations,
  edges,
  canvasAnnotations,
  definitions,
  binaryFiles = [],
  selectedStationId,
  selectedEdgeId,
  onMultiSelectionChange,
  onSelectStation,
  onSelectEdge,
  onMoveStation,
  onResizeStation,
  onRenameStation,
  onDropNewStation,
  onAddStationAndConnect,
  onPasteSubgraph,
  onCreateNewStationTemplate,
  onShowNotice,
  onAssignToStation,
  onRemoveFromStation,
  onAssignBinaryFileToStation,
  onRemoveBinaryFileFromStation,
  onAssignBinaryFileToWorkflow,
  onDropBinaryFiles,
  onConnectStations,
  onDeleteStation,
  onCreateCanvasPhaseFrame,
  onAddStationsToCanvasPhaseFrame,
  onRenameCanvasPhaseFrame,
  onRemoveStationsFromCanvasPhaseFrame,
  onDeleteCanvasPhaseFrame,
  onAddCanvasStickyNote,
  onUpdateCanvasStickyNote,
  onDeleteCanvasStickyNote,
  onDuplicateStation,
  onEditStationDefinition,
  onDeleteEdge,
  onOpenLibrary,
  onOpenInspector,
  onAutoLayout,
  onLoadStarterTemplate,
  onOpenLibraryDrawer,
  onOpenInspectorDrawer,
  draggingDefinition = null,
  touchDropTargetStationId = null,
  onDragEndDefinition,
  isDark = false,
  onBeginStationDrag,
  onEndStationDrag,
  canUndo = false,
  canRedo = false,
  undoLabel = null,
  redoLabel = null,
  onUndo,
  onRedo,
  lintReport,
  onFocusLintTarget,
  highlightedStationId = null,
  focusRequest = null,
  zoomCommand = null,
  diagnosticsOpen,
  onToggleDiagnostics,
  shortcutsOpen,
  onToggleShortcuts,
  snapToGridEnabled = true,
  onToggleSnapToGrid,
  defaultShowMinimap = false,
  defaultShowArtifactLinks = false,
  defaultExpandStationIo = false,
  leftSidebarCollapsed = false,
  rightSidebarCollapsed = false,
  onExpandLeftSidebar,
  onExpandRightSidebar,
}: PipelineCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);

  const [showArtifactDependencies, setShowArtifactDependencies] = useState(
    defaultShowArtifactLinks,
  );
  const [allArtifactsExpanded, setAllArtifactsExpanded] = useState(defaultExpandStationIo);
  const [minimapOpen, setMinimapOpen] = useState(defaultShowMinimap);
  const [alignmentGuides, setAlignmentGuides] = useState<AlignmentGuide[]>([]);
  const [quickAddState, setQuickAddState] = useState<{
    sourceId: string;
    canvasX: number;
    canvasY: number;
    clientX: number;
    clientY: number;
  } | null>(null);
  const [stationHeights, setStationHeights] = useState<Record<string, number>>({});
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 900,
    height: 600,
  });
  const clipboardRef = useRef<CanvasClipboardPayload | null>(null);
  const pasteIdCounterRef = useRef(0);
  const [artifactTrace, setArtifactTrace] = useState<{ stationId: string; kind: 'input' | 'output'; name: string } | null>(null);
  const [diagnosticFocus, setDiagnosticFocus] = useState<{ id: string; sequence: number } | undefined>();
  const diagnosticSequence = useRef(0);
  const [nodeDrag, setNodeDrag] = useState<NodeDragState | null>(null);
  const [nodeResize, setNodeResize] = useState<{ stationId: string; width: number } | null>(null);
  const [wireDrag, setWireDrag] = useState<WireDragState | null>(null);
  const [clickConnectSourceId, setClickConnectSourceId] = useState<string | null>(null);
  const [dropTargetStationId, setDropTargetStationId] = useState<string | null>(null);
  const [isCanvasDropActive, setIsCanvasDropActive] = useState(false);
  const [externalFilesOver, setExternalFilesOver] = useState(false);
  const [focusStickyNoteId, setFocusStickyNoteId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<
    | { kind: 'canvas'; x: number; y: number; canvasX: number; canvasY: number }
    | { kind: 'station' | 'edge' | 'phase-frame' | 'sticky-note'; id: string; x: number; y: number }
    | null
  >(null);

  const {
    selectedStationIds,
    setSelectedStationIds,
    selectionDrag,
    setSelectionDrag,
    commitMarqueeSelection,
  } = useCanvasMarquee({
    workflowId,
    stations,
    selectedStationId,
    onMultiSelectionChange,
    onSelectStation,
    onSelectEdge,
  });

  const defMap = useMemo(
    () => new Map(definitions.map((d) => [d.id, d])),
    [definitions],
  );
  const binaryFileMap = useMemo(
    () => new Map(binaryFiles.map((f) => [f.id, f])),
    [binaryFiles],
  );

  // Locally projected stations while dragging so 60fps movement avoids root workspace recomputation
  const displayStations = useMemo(() => {
    if (!nodeDrag && !nodeResize) return stations;
    const positions = nodeDrag
      ? new Map(translateStationPositions(
          nodeDrag.positions,
          nodeDrag.currentX - nodeDrag.originX,
          nodeDrag.currentY - nodeDrag.originY,
        ).map((position) => [position.id, position]))
      : new Map<string, StationPosition>();
    return stations.map((st) =>
      positions.has(st.id)
        ? { ...st, ...positions.get(st.id)! }
        : st.id === nodeResize?.stationId
          ? { ...st, width: nodeResize.width }
        : st,
    );
  }, [stations, nodeDrag, nodeResize]);

  const stationMap = useMemo(
    () => new Map(displayStations.map((s) => [s.id, s])),
    [displayStations],
  );
  const phaseFrameLayouts = useMemo(
    () => (canvasAnnotations?.phaseFrames || []).flatMap((frame) => {
      const bounds = getCanvasPhaseFrameBounds(frame, stationMap, stationHeights);
      return bounds ? [{ frame, bounds }] : [];
    }),
    [canvasAnnotations?.phaseFrames, stationMap, stationHeights],
  );

  const {
    zoom,
    setZoom,
    pan,
    setPan,
    panDrag,
    setPanDrag,
    activePointersRef,
    pinchStartRef,
    clientToCanvas,
    handleFitView,
    zoomIn,
    zoomOut,
    resetZoom,
    panToWorldPoint,
  } = useCanvasViewport({
    viewportRef,
    stations,
    edges,
    stationMap,
    focusRequest,
    zoomCommand,
  });

  // Measure actual station card heights and viewport dimensions for smart edge routing & minimap
  const measureCanvasGeometry = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setViewportSize((prev) =>
        prev.width === Math.round(rect.width) && prev.height === Math.round(rect.height)
          ? prev
          : { width: Math.round(rect.width), height: Math.round(rect.height) },
      );
    }
    const nextHeights: Record<string, number> = {};
    viewport.querySelectorAll<HTMLElement>('[data-station-id]').forEach((node) => {
      const id = node.dataset.stationId;
      if (id && node.offsetHeight > 0) {
        nextHeights[id] = node.offsetHeight;
      }
    });
    setStationHeights((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(nextHeights);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === nextHeights[k])
      ) {
        return prev;
      }
      return nextHeights;
    });
  }, []);

  useEffect(() => {
    measureCanvasGeometry();
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => measureCanvasGeometry());
    observer.observe(viewport);
    viewport.querySelectorAll<HTMLElement>('[data-station-id]').forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [measureCanvasGeometry, stations, allArtifactsExpanded]);

  const stationDefinitions = useMemo(
    () => definitions.filter((d) => d.kind === 'station'),
    [definitions],
  );

  const stationDiagnosticsById = useMemo(() => {
    const map = new Map<string, LintDiagnostic[]>();
    for (const d of lintReport.diagnostics) {
      if (d.target.kind === 'station') {
        const list = map.get(d.target.stationId) || [];
        list.push(d);
        map.set(d.target.stationId, list);
      }
    }
    return map;
  }, [lintReport.diagnostics]);

  const edgeDiagnosticsById = useMemo(() => {
    const map = new Map<string, LintDiagnostic[]>();
    for (const d of lintReport.diagnostics) {
      if (d.target.kind === 'edge') {
        const list = map.get(d.target.edgeId) || [];
        list.push(d);
        map.set(d.target.edgeId, list);
      }
    }
    return map;
  }, [lintReport.diagnostics]);

  // Copy/paste selected station(s) & internal edges with Ctrl/Cmd+C and Ctrl/Cmd+V
  useEffect(() => {
    const isEditable = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      if (isEditable(e.target)) return;
      if (document.querySelector('[role="dialog"][aria-modal="true"]')) return;
      const key = e.key.toLowerCase();

      if (key === 'c') {
        // Respect native text selection if user highlighted text on the page
        const selectionText = window.getSelection?.()?.toString();
        if (selectionText && selectionText.length > 0) return;
        const ids =
          selectedStationIds.size > 0
            ? Array.from(selectedStationIds)
            : selectedStationId
              ? [selectedStationId]
              : [];
        if (ids.length === 0) return;
        const payload = buildClipboardPayload(ids, stations, edges);
        if (payload) {
          e.preventDefault();
          clipboardRef.current = payload;
          onShowNotice?.(
            payload.stations.length === 1
              ? `Copied ${payload.stations[0].label}`
              : `Copied ${payload.stations.length} stations${payload.edges.length > 0 ? ` and ${payload.edges.length} connection${payload.edges.length === 1 ? '' : 's'}` : ''}`,
          );
        }
      } else if (key === 'v' && clipboardRef.current && onPasteSubgraph) {
        e.preventDefault();
        const existingIds = new Set([
          ...stations.map((s) => s.id),
          ...edges.map((ed) => ed.id),
        ]);
        const stamp = Date.now().toString(36);
        const makeId = (prefix: 'st' | 'edge') => {
          let id: string;
          do {
            id = `${prefix}-${stamp}-${++pasteIdCounterRef.current}`;
          } while (existingIds.has(id));
          existingIds.add(id);
          return id;
        };
        const pasted = materializePastedSubgraph(clipboardRef.current, stations, makeId, 32);
        clipboardRef.current = {
          ...clipboardRef.current,
          pasteCount: pasted.nextPasteCount,
        };
        onPasteSubgraph(pasted.stations, pasted.edges);
        setSelectedStationIds(new Set(pasted.stations.map((s) => s.id)));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedStationIds, selectedStationId, stations, edges, onPasteSubgraph, onShowNotice, setSelectedStationIds]);

  const artifactDependencies = useMemo(
    () => showArtifactDependencies ? findArtifactDependencies(stations, edges, definitions) : [],
    [stations, edges, definitions, showArtifactDependencies],
  );
  const artifactMatches = useMemo(
    () => findArtifactMatches(stations, edges, definitions),
    [stations, edges, definitions],
  );
  const tracedStations = useMemo(() => {
    const ids = new Set<string>();
    if (!artifactTrace) return ids;
    for (const match of artifactMatches) {
      if (!match.artifacts.some((artifact) => normalizeArtifactName(artifact) === normalizeArtifactName(artifactTrace.name))) continue;
      if (artifactTrace.kind === 'input' && match.targetId === artifactTrace.stationId) ids.add(match.sourceId);
      if (artifactTrace.kind === 'output' && match.sourceId === artifactTrace.stationId) ids.add(match.targetId);
    }
    return ids;
  }, [artifactMatches, artifactTrace]);

  const stageIndexByStationId = useMemo(() => {
    const topo = computeTopologicalStages(stations, edges);
    const map = new Map<string, number>();
    topo.ordered.forEach((st, idx) => map.set(st.id, idx + 1));
    return map;
  }, [stations, edges]);

  // Pointer handlers on canvas viewport (supports mouse + touch pan & two-finger pinch zoom)
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(dist, 1), zoom };
      setPanDrag(null);
      setNodeDrag(null);
      setSelectionDrag(null);
      return;
    }

    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
      if (e.shiftKey && e.pointerType === 'mouse') {
        setSelectionDrag({
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          currentX: e.clientX,
          currentY: e.clientY,
        });
        e.currentTarget.setPointerCapture(e.pointerId);
        return;
      }
      setSelectedStationIds(new Set());
      onSelectStation(null);
      onSelectEdge(null);
      setClickConnectSourceId(null);
      setPanDrag({
        pointerStartX: e.clientX,
        pointerStartY: e.clientY,
        originPanX: pan.x,
        originPanY: pan.y,
      });
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (activePointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scaleFactor = dist / pinchStartRef.current.dist;
      const nextZoom = Math.min(1.5, Math.max(0.35, pinchStartRef.current.zoom * scaleFactor));
      setZoom(Number(nextZoom.toFixed(2)));
      return;
    }

    if (selectionDrag && e.pointerId === selectionDrag.pointerId) {
      setSelectionDrag((previous) => previous ? { ...previous, currentX: e.clientX, currentY: e.clientY } : null);
      return;
    }

    if (nodeDrag) {
      const moveDist = Math.hypot(
        e.clientX - nodeDrag.pointerStartX,
        e.clientY - nodeDrag.pointerStartY,
      );
      if (moveDist <= 3) return;
      if (viewportRef.current && !viewportRef.current.hasPointerCapture(e.pointerId)) {
        try {
          viewportRef.current.setPointerCapture(e.pointerId);
        } catch {
          // ignore if pointer is no longer active
        }
      }
      const dx = (e.clientX - nodeDrag.pointerStartX) / zoom;
      const dy = (e.clientY - nodeDrag.pointerStartY) / zoom;
      const rawX = nodeDrag.originX + dx;
      const rawY = nodeDrag.originY + dy;

      let nextX = snapToGridEnabled ? snapToGrid(rawX) : Math.round(rawX);
      let nextY = snapToGridEnabled ? snapToGrid(rawY) : Math.round(rawY);
      let guides: AlignmentGuide[] = [];

      // Magnetic alignment snapping when dragging a single station card
      if (nodeDrag.positions.length === 1) {
        const draggedId = nodeDrag.positions[0].id;
        const draggedStation = stations.find((s) => s.id === draggedId);
        if (draggedStation) {
          const movingBox = {
            id: draggedId,
            x: Math.round(rawX),
            y: Math.round(rawY),
            width: getStationWidth(draggedStation),
            height: stationHeights[draggedId] || DEFAULT_STATION_HEIGHT,
          };
          const otherBoxes = stations
            .filter((s) => s.id !== draggedId)
            .map((s) => ({
              id: s.id,
              x: s.x,
              y: s.y,
              width: getStationWidth(s),
              height: stationHeights[s.id] || DEFAULT_STATION_HEIGHT,
            }));
          const aligned = computeAlignmentSnap(movingBox, otherBoxes, 6);
          if (aligned.guides.some((g) => g.orientation === 'vertical')) {
            nextX = aligned.x;
          }
          if (aligned.guides.some((g) => g.orientation === 'horizontal')) {
            nextY = aligned.y;
          }
          guides = aligned.guides;
        }
      }

      setAlignmentGuides(guides);
      if (nextX !== nodeDrag.currentX || nextY !== nodeDrag.currentY) {
        setNodeDrag((prev) =>
          prev ? { ...prev, currentX: nextX, currentY: nextY } : null,
        );
      }
      return;
    }

    if (wireDrag) {
      const pt = clientToCanvas(e.clientX, e.clientY);
      setWireDrag((prev) =>
        prev ? { ...prev, currentX: pt.x, currentY: pt.y } : null,
      );
      return;
    }

    if (panDrag) {
      setPan({
        x: panDrag.originPanX + (e.clientX - panDrag.pointerStartX),
        y: panDrag.originPanY + (e.clientY - panDrag.pointerStartY),
      });
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      pinchStartRef.current = null;
    }

    if (e.type === 'pointercancel') {
      setNodeDrag(null);
      setAlignmentGuides([]);
      setSelectionDrag(null);
      setPanDrag(null);
      setWireDrag(null);
      return;
    }

    if (selectionDrag && e.pointerId === selectionDrag.pointerId) {
      commitMarqueeSelection(e.currentTarget, selectionDrag, e.clientX, e.clientY);
    }

    if (wireDrag) {
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const targetStationEl = el?.closest('[data-station-id]') as HTMLElement | null;
      const targetId = targetStationEl?.dataset.stationId;
      if (targetId && targetId !== wireDrag.sourceId) {
        onConnectStations(wireDrag.sourceId, targetId);
        setClickConnectSourceId(null);
      } else {
        const dist = Math.hypot(
          wireDrag.currentX - wireDrag.startX,
          wireDrag.currentY - wireDrag.startY,
        );
        if (dist < 14) {
          setClickConnectSourceId((prev) =>
            prev === wireDrag.sourceId ? null : wireDrag.sourceId,
          );
        } else if (onAddStationAndConnect && stationDefinitions.length > 0) {
          setQuickAddState({
            sourceId: wireDrag.sourceId,
            canvasX: Math.max(24, Math.round(wireDrag.currentX)),
            canvasY: Math.max(24, Math.round(wireDrag.currentY - PORT_OFFSET_Y)),
            clientX: e.clientX,
            clientY: e.clientY,
          });
          setClickConnectSourceId(null);
        }
      }
      setWireDrag(null);
    }

    if (nodeDrag) {
      const moved =
        nodeDrag.currentX !== nodeDrag.originX ||
        nodeDrag.currentY !== nodeDrag.originY;
      const committedDrag = nodeDrag;
      setNodeDrag(null);
      setAlignmentGuides([]);
      if (moved) {
        onBeginStationDrag?.();
        for (const position of translateStationPositions(
          committedDrag.positions,
          committedDrag.currentX - committedDrag.originX,
          committedDrag.currentY - committedDrag.originY,
        )) {
          onMoveStation(position.id, position.x, position.y);
        }
        onEndStationDrag?.();
      }
    }

    if (panDrag) {
      setPanDrag(null);
    }
  };

  // Extract dragged definition or binary file payload reliably across browsers and iframes
  const extractDragPayload = useCallback(
    (e: React.DragEvent): { id: string; kind: DefinitionKind | 'file' } | null => {
      const filePayload = e.dataTransfer.getData('application/x-pipespec-file');
      if (filePayload) {
        try {
          const parsed = JSON.parse(filePayload) as { id?: string };
          if (parsed.id) {
            return { id: parsed.id, kind: 'file' };
          }
        } catch {
          // fall through
        }
      }
      const custom = e.dataTransfer.getData('application/x-pipespec-def');
      if (custom) {
        try {
          const parsed = JSON.parse(custom) as { id?: string; kind?: DefinitionKind };
          if (parsed.id && parsed.kind) {
            return { id: parsed.id, kind: parsed.kind };
          }
        } catch {
          // fall through
        }
      }
      const plain = e.dataTransfer.getData('text/plain');
      if (plain && plain.startsWith('pipespec:')) {
        const [, kind, ...rest] = plain.split(':');
        const id = rest.join(':');
        if (
          id &&
          (kind === 'station' ||
            kind === 'agent' ||
            kind === 'skill' ||
            kind === 'workflow' ||
            kind === 'file')
        ) {
          return { id, kind };
        }
      }
      if (draggingDefinition) {
        return { id: draggingDefinition.id, kind: draggingDefinition.kind };
      }
      return null;
    },
    [draggingDefinition],
  );

  const isPipeSpecDragEvent = useCallback(
    (e: React.DragEvent): boolean => {
      if (draggingDefinition) return true;
      const types = Array.from(e.dataTransfer.types || []);
      return (
        types.includes('application/x-pipespec-def') ||
        types.includes('application/x-pipespec-file') ||
        hasNativeFileDrag(e.dataTransfer) ||
        types.includes('text/plain')
      );
    },
    [draggingDefinition],
  );

  const isDraggingAssignable =
    draggingDefinition?.kind === 'agent' || draggingDefinition?.kind === 'skill';

  const handleCanvasDragOver = (e: React.DragEvent) => {
    if (isPipeSpecDragEvent(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      setExternalFilesOver(hasNativeFileDrag(e.dataTransfer));
      if (!isDraggingAssignable) {
        setIsCanvasDropActive(true);
      }
    }
  };

  const handleCanvasDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsCanvasDropActive(false);
      setDropTargetStationId(null);
      setExternalFilesOver(false);
    }
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsCanvasDropActive(false);
    setDropTargetStationId(null);
    setExternalFilesOver(false);
    if (hasNativeFileDrag(e.dataTransfer)) {
      onDropBinaryFiles?.(Array.from(e.dataTransfer.files), null);
      return;
    }
    const payload = extractDragPayload(e);
    onDragEndDefinition?.();
    if (!payload) return;

    const pt = clientToCanvas(e.clientX, e.clientY);
    if (payload.kind === 'station') {
      const dropX = Math.max(24, pt.x - STATION_CARD_WIDTH / 2);
      const dropY = Math.max(24, pt.y - 40);
      onDropNewStation(
        payload.id,
        snapToGridEnabled ? snapToGrid(dropX) : Math.round(dropX),
        snapToGridEnabled ? snapToGrid(dropY) : Math.round(dropY),
      );
      return;
    }

    if (payload.kind === 'agent' || payload.kind === 'skill' || payload.kind === 'file') {
      const hitStation = stations.find(
        (s) =>
          pt.x >= s.x - 16 &&
          pt.x <= s.x + getStationWidth(s) + 16 &&
          pt.y >= s.y - 12 &&
          pt.y <= s.y + 230,
      );
      if (hitStation) {
        if (payload.kind === 'file') {
          onAssignBinaryFileToStation?.(hitStation.id, payload.id);
        } else {
          onAssignToStation(hitStation.id, payload.id, payload.kind);
        }
        onSelectStation(hitStation.id);
      } else if (payload.kind === 'file') {
        onAssignBinaryFileToWorkflow?.(payload.id);
      }
    }
  };

  const handleStationDragEnter = useCallback(
    (e: React.DragEvent, stationId: string) => {
      if (isPipeSpecDragEvent(e)) {
        e.preventDefault();
        e.stopPropagation();
        setDropTargetStationId(stationId);
        setExternalFilesOver(hasNativeFileDrag(e.dataTransfer));
      }
    },
    [isPipeSpecDragEvent],
  );

  const handleStationDragOver = useCallback(
    (e: React.DragEvent, stationId: string) => {
      if (isPipeSpecDragEvent(e)) {
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        setDropTargetStationId(stationId);
        setExternalFilesOver(hasNativeFileDrag(e.dataTransfer));
      }
    },
    [isPipeSpecDragEvent],
  );

  const handleStationDragLeave = useCallback((e: React.DragEvent, stationId: string) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDropTargetStationId((curr) => (curr === stationId ? null : curr));
    }
  }, []);

  const handleStationDrop = useCallback(
    (e: React.DragEvent, stationId: string) => {
      e.preventDefault();
      e.stopPropagation();
      setDropTargetStationId(null);
      setIsCanvasDropActive(false);
      setExternalFilesOver(false);
      if (hasNativeFileDrag(e.dataTransfer)) {
        onDropBinaryFiles?.(Array.from(e.dataTransfer.files), stationId);
        onSelectStation(stationId);
        return;
      }
      const payload = extractDragPayload(e);
      onDragEndDefinition?.();
      if (!payload) return;

      if (payload.kind === 'agent' || payload.kind === 'skill') {
        onAssignToStation(stationId, payload.id, payload.kind);
        onSelectStation(stationId);
      } else if (payload.kind === 'file') {
        onAssignBinaryFileToStation?.(stationId, payload.id);
        onSelectStation(stationId);
      } else if (payload.kind === 'station') {
        const rect = viewportRef.current?.getBoundingClientRect();
        const pt = rect
          ? {
              x: (e.clientX - rect.left - pan.x) / zoom,
              y: (e.clientY - rect.top - pan.y) / zoom,
            }
          : { x: 0, y: 0 };
        onDropNewStation(
          payload.id,
          Math.max(24, Math.round(pt.x - STATION_CARD_WIDTH / 2)),
          Math.max(24, Math.round(pt.y - 40)),
        );
      }
    },
    [
      extractDragPayload,
      onDragEndDefinition,
      onAssignToStation,
      onAssignBinaryFileToStation,
      onDropBinaryFiles,
      onSelectStation,
      onDropNewStation,
      pan.x,
      pan.y,
      zoom,
    ],
  );



  const handleStartWireFromOutput = useCallback(
    (e: React.PointerEvent, station: CanvasStation) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      const startX = station.x + getStationWidth(station);
      const startY = station.y + PORT_OFFSET_Y;
      setWireDrag({
        sourceId: station.id,
        startX,
        startY,
        currentX: startX,
        currentY: startY,
      });
      viewportRef.current?.setPointerCapture(e.pointerId);
    },
    [],
  );

  const handleStartNodeDrag = useCallback(
    (e: React.PointerEvent, station: CanvasStation) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button, input')) return;
      if (e.detail >= 2) return;
      if (e.shiftKey) return;
      e.stopPropagation();
      const group = selectedStationIds.has(station.id) ? selectedStationIds : new Set([station.id]);
      setSelectedStationIds(group);
      onSelectStation(station.id);
      onSelectEdge(null);
      setNodeDrag({
        positions: stations.filter((item) => group.has(item.id)).map(({ id, x, y }) => ({ id, x, y })),
        pointerStartX: e.clientX,
        pointerStartY: e.clientY,
        originX: station.x,
        originY: station.y,
        currentX: station.x,
        currentY: station.y,
      });
    },
    [onSelectStation, onSelectEdge, selectedStationIds, stations],
  );

  const handleClickStation = useCallback(
    (e: React.MouseEvent, stationId: string) => {
      e.stopPropagation();
      if (clickConnectSourceId && clickConnectSourceId !== stationId) {
        onConnectStations(clickConnectSourceId, stationId);
        setClickConnectSourceId(null);
        return;
      }
      if (e.shiftKey) {
        const next = new Set(selectedStationIds);
        if (next.has(stationId)) next.delete(stationId);
        else next.add(stationId);
        setSelectedStationIds(next);
        onSelectStation(next.has(stationId) ? stationId : [...next].pop() || null);
      } else {
        setSelectedStationIds(new Set([stationId]));
        onSelectStation(stationId);
      }
      onSelectEdge(null);
    },
    [clickConnectSourceId, onConnectStations, onSelectStation, onSelectEdge, selectedStationIds],
  );

  const handleInputPortClick = useCallback(
    (e: React.MouseEvent, targetStationId: string) => {
      e.stopPropagation();
      if (clickConnectSourceId && clickConnectSourceId !== targetStationId) {
        onConnectStations(clickConnectSourceId, targetStationId);
        setClickConnectSourceId(null);
      } else {
        onSelectStation(targetStationId);
      }
    },
    [clickConnectSourceId, onConnectStations, onSelectStation],
  );

  const handleOpenDiagnostics = useCallback(() => {
    setDiagnosticFocus(undefined);
    onToggleDiagnostics(true);
  }, [onToggleDiagnostics]);

  const closeContextMenu = useCallback(() => setContextMenu(null), []);
  const handleContextMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element;
    const phaseFrame = target.closest<HTMLElement>('[data-phase-frame-id]');
    const stickyNote = target.closest<HTMLElement>('[data-sticky-note-id]');
    if (target.closest('[data-canvas-overlay]') && !phaseFrame && !stickyNote) return;
    const station = target.closest<HTMLElement>('[data-station-id]');
    const edge = target.closest<HTMLElement>('[data-edge-id]');
    const isBackground = target === event.currentTarget || target.getAttribute('data-canvas-bg') === 'true';
    if (!phaseFrame && !stickyNote && !station && !edge && !isBackground) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const position = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    setClickConnectSourceId(null);
    if (phaseFrame?.dataset.phaseFrameId) {
      setContextMenu({
        kind: 'phase-frame',
        id: phaseFrame.dataset.phaseFrameId,
        ...position,
      });
    } else if (stickyNote?.dataset.stickyNoteId) {
      setContextMenu({
        kind: 'sticky-note',
        id: stickyNote.dataset.stickyNoteId,
        ...position,
      });
    } else if (station?.dataset.stationId) {
      const id = station.dataset.stationId;
      if (!selectedStationIds.has(id)) setSelectedStationIds(new Set([id]));
      onSelectStation(id);
      onSelectEdge(null);
      setContextMenu({ kind: 'station', id, ...position });
    } else if (edge?.dataset.edgeId) {
      const id = edge.dataset.edgeId;
      onSelectEdge(id);
      onSelectStation(null);
      setContextMenu({ kind: 'edge', id, ...position });
    } else {
      onSelectStation(null);
      onSelectEdge(null);
      const worldPosition = clientToCanvas(event.clientX, event.clientY);
      setContextMenu({
        kind: 'canvas',
        ...position,
        canvasX: worldPosition.x,
        canvasY: worldPosition.y,
      });
    }
  };

  const selectedIdsForGrouping = selectedStationIds.size > 0
    ? [...selectedStationIds]
    : selectedStationId
      ? [selectedStationId]
      : [];
  const createFrameFromSelection = () => {
    const frameId = onCreateCanvasPhaseFrame?.(selectedIdsForGrouping);
    if (frameId) setContextMenu(null);
  };

  let menuItems: CanvasMenuItem[] = [];
  if (contextMenu?.kind === 'canvas') {
    menuItems = [
      { label: 'Undo', action: () => onUndo?.(), disabled: !canUndo || !onUndo },
      { label: 'Redo', action: () => onRedo?.(), disabled: !canRedo || !onRedo },
      { label: 'Fit to view', action: handleFitView },
      { label: 'Auto-layout', action: onAutoLayout, disabled: stations.length === 0 },
      { label: snapToGridEnabled ? 'Disable snap to grid' : 'Enable snap to grid', action: () => onToggleSnapToGrid?.(), disabled: !onToggleSnapToGrid },
      {
        label: 'Group selected stations in a phase frame',
        action: createFrameFromSelection,
        disabled: selectedIdsForGrouping.length === 0 || !onCreateCanvasPhaseFrame,
      },
      {
        label: 'Add sticky note here',
        action: () => {
          const noteId = onAddCanvasStickyNote?.(contextMenu.canvasX, contextMenu.canvasY);
          if (noteId) setFocusStickyNoteId(noteId);
        },
        disabled: !onAddCanvasStickyNote,
      },
      { label: 'Open station library', action: onOpenLibrary },
    ];
  } else if (contextMenu?.kind === 'station') {
    const id = contextMenu.id;
    const station = stationMap.get(id);
    const definition = station ? defMap.get(station.definitionId) : undefined;
    menuItems = [
      { label: 'Inspect station', action: onOpenInspector },
      {
        label: 'Edit station',
        action: () => {
          if (definition?.kind === 'station') onEditStationDefinition(definition);
        },
        disabled: definition?.kind !== 'station',
      },
      { label: 'Duplicate station', action: () => onDuplicateStation(id) },
      { label: 'Start connection', action: () => setClickConnectSourceId(id) },
      { label: 'View diagnostics', action: handleOpenDiagnostics },
      {
        label: 'Group selected stations in a phase frame',
        action: createFrameFromSelection,
        disabled: selectedIdsForGrouping.length === 0 || !onCreateCanvasPhaseFrame,
      },
      { label: 'Delete station', action: () => onDeleteStation(id) },
    ];
  } else if (contextMenu?.kind === 'phase-frame') {
    const id = contextMenu.id;
    menuItems = [
      {
        label: 'Add selected stations to this phase',
        action: () => onAddStationsToCanvasPhaseFrame?.(id, selectedIdsForGrouping),
        disabled: selectedIdsForGrouping.length === 0 || !onAddStationsToCanvasPhaseFrame,
      },
      {
        label: 'Remove selected stations from this phase',
        action: () => onRemoveStationsFromCanvasPhaseFrame?.(id, selectedIdsForGrouping),
        disabled: selectedIdsForGrouping.length === 0 || !onRemoveStationsFromCanvasPhaseFrame,
      },
      {
        label: 'Delete phase frame',
        action: () => onDeleteCanvasPhaseFrame?.(id),
        disabled: !onDeleteCanvasPhaseFrame,
      },
    ];
  } else if (contextMenu?.kind === 'sticky-note') {
    const id = contextMenu.id;
    menuItems = [
      {
        label: 'Delete sticky note',
        action: () => onDeleteCanvasStickyNote?.(id),
        disabled: !onDeleteCanvasStickyNote,
      },
    ];
  } else if (contextMenu?.kind === 'edge') {
    const id = contextMenu.id;
    menuItems = [
      { label: 'Inspect connection', action: onOpenInspector },
      { label: 'Delete connection', action: () => onDeleteEdge(id) },
    ];
  }

  return (
    <div
      ref={viewportRef}
      tabIndex={-1}
      data-testid="pipeline-canvas"
      data-canvas-bg="true"
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onContextMenu={handleContextMenu}
      onDragEnter={handleCanvasDragOver}
      onDragOver={handleCanvasDragOver}
      onDragLeave={handleCanvasDragLeave}
      onDrop={handleCanvasDrop}
      className={`relative flex-1 overflow-hidden canvas-dot-grid bg-slate-50 dark:bg-slate-950 select-none touch-none outline-none ${
        panDrag ? 'cursor-grabbing' : 'cursor-default'
      } ${isCanvasDropActive ? 'ring-2 ring-inset ring-blue-500/60' : ''}`}
    >
      {/* Desktop Edge Triggers for Collapsed Sidebars (xl+) */}
      {leftSidebarCollapsed && onExpandLeftSidebar && (
        <button
          type="button"
          data-testid="expand-left-sidebar"
          data-tour="library-trigger"
          onClick={(e) => {
            e.stopPropagation();
            onExpandLeftSidebar();
          }}
          aria-label="Expand library sidebar"
          title="Expand library sidebar ([)"
          className="hidden xl:inline-flex items-center gap-1.5 absolute top-3 left-3 z-20 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <PanelLeftOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
          <span>Library</span>
        </button>
      )}
      {rightSidebarCollapsed && onExpandRightSidebar && (
        <button
          type="button"
          data-testid="expand-right-sidebar"
          data-tour="inspector-trigger"
          onClick={(e) => {
            e.stopPropagation();
            onExpandRightSidebar();
          }}
          aria-label="Expand inspector sidebar"
          title="Expand inspector sidebar (])"
          className="hidden xl:inline-flex items-center gap-1.5 absolute top-3 right-3 z-20 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <span>Inspector</span>
          <PanelRightOpen className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" aria-hidden="true" />
        </button>
      )}

      {/* Click-to-connect active instruction banner */}
      {clickConnectSourceId && (
        <div
          role="status"
          className="absolute top-3 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-3.5 py-2 bg-slate-900 dark:bg-blue-600 text-white text-xs rounded-md shadow-md"
        >
          <span>
            Connecting from{' '}
            <strong>{stationMap.get(clickConnectSourceId)?.label}</strong> — click another
            station’s input port to complete edge
          </span>
          <button
            type="button"
            onClick={() => setClickConnectSourceId(null)}
            className="text-slate-300 dark:text-blue-100 hover:text-white underline underline-offset-2"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Empty Canvas State */}
      {stations.length === 0 && (
        <div className="absolute inset-0 flex items-center justify-center p-8 pointer-events-none">
          <div className="max-w-md text-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-6 space-y-3 pointer-events-auto shadow-xs">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Start building your AI pipeline
            </h3>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Drag stations from the library onto the canvas and connect ports to wire your pipeline.
            </p>
            <div className="pt-1 flex items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={onLoadStarterTemplate}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md transition-colors whitespace-nowrap"
              >
                Load Starter Pipeline
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Transformed World Layer */}
      <div
        data-canvas-bg="true"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0"
      >
        {phaseFrameLayouts.map(({ frame, bounds }) => (
          <CanvasPhaseFrameCard
            key={frame.id}
            frame={frame}
            bounds={bounds}
            isDark={isDark}
            onRename={onRenameCanvasPhaseFrame}
          />
        ))}

        <CanvasEdgePaths
          edges={edges}
          stationMap={stationMap}
          stationHeights={stationHeights}
          selectedEdgeId={selectedEdgeId}
          edgeDiagnosticsById={edgeDiagnosticsById}
          isDark={isDark}
          wireDrag={wireDrag}
          onSelectEdge={onSelectEdge}
          onSelectStation={onSelectStation}
        />

        <CanvasArtifactDependencies
          dependencies={artifactDependencies}
          stationMap={stationMap}
          isDark={isDark}
        />

        {/* Magnetic Alignment Guides while dragging */}
        {alignmentGuides.length > 0 && (
          <svg
            className="absolute inset-0 overflow-visible pointer-events-none z-20"
            width="1"
            height="1"
            aria-hidden="true"
            data-testid="alignment-guides"
          >
            {alignmentGuides.map((guide, idx) =>
              guide.orientation === 'vertical' ? (
                <line
                  key={`v-${guide.position}-${idx}`}
                  x1={guide.position}
                  y1={guide.start}
                  x2={guide.position}
                  y2={guide.end}
                  stroke={isDark ? '#60A5FA' : '#2563EB'}
                  strokeWidth="1"
                  strokeDasharray="4 3"
                />
              ) : (
                <line
                  key={`h-${guide.position}-${idx}`}
                  x1={guide.start}
                  y1={guide.position}
                  x2={guide.end}
                  y2={guide.position}
                  stroke={isDark ? '#60A5FA' : '#2563EB'}
                  strokeWidth="1"
                  strokeDasharray="4 3"
                />
              ),
            )}
          </svg>
        )}

        {/* Station Nodes Layer */}
        {displayStations.map((station) => {
          const def = defMap.get(station.definitionId);
          const assignedAgents = station.agentIds
            .map((id) => defMap.get(id))
            .filter((d): d is MarkdownDefinition => Boolean(d));
          const assignedSkills = station.skillIds
            .map((id) => defMap.get(id))
            .filter((d): d is MarkdownDefinition => Boolean(d));
          const assignedBinaryFiles = (station.binaryFileIds || [])
            .map((id) => binaryFileMap.get(id))
            .filter((f): f is BinaryFileAsset => Boolean(f));

          return (
            <StationNodeCard
              key={station.id}
              station={station}
              definition={def}
              assignedAgents={assignedAgents}
              assignedSkills={assignedSkills}
              assignedBinaryFiles={assignedBinaryFiles}
              orderNum={stageIndexByStationId.get(station.id) || 0}
              isSelected={selectedStationIds.has(station.id)}
              isHighlighted={highlightedStationId === station.id || tracedStations.has(station.id)}
              isDropTarget={
                dropTargetStationId === station.id || touchDropTargetStationId === station.id
              }
              isExternalFileDrop={externalFilesOver && dropTargetStationId === station.id}
              isDraggingAssignable={isDraggingAssignable}
              isConnectTargetCandidate={
                Boolean(clickConnectSourceId) && clickConnectSourceId !== station.id
              }
              isWireSourceActive={
                clickConnectSourceId === station.id || wireDrag?.sourceId === station.id
              }
              isDraggingNode={Boolean(nodeDrag?.positions.some((position) => position.id === station.id))}
              isResizing={nodeResize?.stationId === station.id}
              zoom={zoom}
              draggingDefinition={draggingDefinition}
              lintSeverity={lintReport.stationSeverity[station.id]}
              stationDiagnostics={stationDiagnosticsById.get(station.id)}
              artifactContract={lintReport.artifactContracts[station.id]}
              defaultArtifactsExpanded={allArtifactsExpanded}
              onTraceArtifact={(stationId, kind, name) => setArtifactTrace({ stationId, kind, name })}
              onClearArtifactTrace={() => setArtifactTrace(null)}
              onMissingArtifact={(stationId) => {
                setDiagnosticFocus({ id: `missing-artifact-${stationId}`, sequence: ++diagnosticSequence.current });
                onToggleDiagnostics(true);
              }}
              onDragEnter={handleStationDragEnter}
              onDragOver={handleStationDragOver}
              onDragLeave={handleStationDragLeave}
              onDrop={handleStationDrop}
              onClickStation={handleClickStation}
              onInputPortClick={handleInputPortClick}
              onStartWireFromOutput={handleStartWireFromOutput}
              onStartNodeDrag={handleStartNodeDrag}
              onPreviewWidth={(width) => setNodeResize(width === null ? null : { stationId: station.id, width })}
              onResizeStation={onResizeStation}
              onRenameStation={onRenameStation}
              onDeleteStation={onDeleteStation}
              onRemoveFromStation={onRemoveFromStation}
              onRemoveBinaryFileFromStation={onRemoveBinaryFileFromStation}
              onOpenDiagnostics={handleOpenDiagnostics}
            />
          );
        })}

        {/* Edge Labels Layer (rendered above nodes so labels never clip behind cards) */}
        <CanvasEdgeLabels
          edges={edges}
          stationMap={stationMap}
          stationHeights={stationHeights}
          selectedEdgeId={selectedEdgeId}
          edgeDiagnosticsById={edgeDiagnosticsById}
          onSelectEdge={onSelectEdge}
          onSelectStation={onSelectStation}
          onOpenDiagnostics={handleOpenDiagnostics}
        />

        {(canvasAnnotations?.stickyNotes || []).map((note) => (
          <CanvasStickyNoteCard
            key={note.id}
            note={note}
            zoom={zoom}
            isDark={isDark}
            autoFocus={focusStickyNoteId === note.id}
            onUpdate={onUpdateCanvasStickyNote}
          />
        ))}
      </div>

      {selectionDrag && viewportRef.current && (
        <div
          data-testid="station-selection-box"
          aria-hidden="true"
          className="absolute z-10 pointer-events-none border border-blue-600 bg-blue-500/10 dark:border-blue-400 dark:bg-blue-400/10"
          style={{
            left: Math.min(selectionDrag.startX, selectionDrag.currentX) - viewportRef.current.getBoundingClientRect().left,
            top: Math.min(selectionDrag.startY, selectionDrag.currentY) - viewportRef.current.getBoundingClientRect().top,
            width: Math.abs(selectionDrag.currentX - selectionDrag.startX),
            height: Math.abs(selectionDrag.currentY - selectionDrag.startY),
          }}
        />
      )}

      {externalFilesOver && isCanvasDropActive && !dropTargetStationId && (
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-20 -translate-x-1/2 rounded bg-blue-700 px-3 py-2 text-xs font-medium text-white shadow">
          Drop to attach to the workflow and upload publicly
        </div>
      )}

      {/* Drag-from-output-port quick-add station popover */}
      {quickAddState && onAddStationAndConnect && (
        <QuickAddStationPopover
          clientX={quickAddState.clientX}
          clientY={quickAddState.clientY}
          sourceLabel={stationMap.get(quickAddState.sourceId)?.label || 'Station'}
          stationDefinitions={stationDefinitions}
          onPickStation={(definitionId) => {
            onAddStationAndConnect(quickAddState.sourceId, definitionId, {
              x: quickAddState.canvasX,
              y: quickAddState.canvasY,
            });
            setQuickAddState(null);
          }}
          onCreateNewStation={onCreateNewStationTemplate}
          onClose={() => setQuickAddState(null)}
        />
      )}

      {/* Collapsible Corner Minimap */}
      {minimapOpen && stations.length > 0 && (
        <CanvasMinimap
          stations={displayStations}
          edges={edges}
          selectedStationIds={selectedStationIds}
          pan={pan}
          zoom={zoom}
          viewportSize={viewportSize}
          stationHeights={stationHeights}
          onPanToWorldPoint={panToWorldPoint}
          onClose={() => setMinimapOpen(false)}
        />
      )}

      {/* Diagnostics & Shortcuts Popovers */}
      {diagnosticsOpen && (
        <DiagnosticsPopover
          key={diagnosticFocus?.sequence || 'all'}
          report={lintReport}
          initialDiagnosticId={diagnosticFocus?.id}
          onSelectDiagnostic={onFocusLintTarget}
          onClose={() => onToggleDiagnostics(false)}
        />
      )}

      {shortcutsOpen && (
        <ShortcutsPopover onClose={() => onToggleShortcuts(false)} />
      )}

      {/* Responsive Bottom Canvas Controls Bar */}
      <CanvasToolbar
        zoom={zoom}
        stationCount={stations.length}
        selectedStationId={selectedStationId}
        selectedEdgeId={selectedEdgeId}
        canUndo={canUndo}
        canRedo={canRedo}
        undoLabel={undoLabel}
        redoLabel={redoLabel}
        lintReport={lintReport}
        diagnosticsOpen={diagnosticsOpen}
        shortcutsOpen={shortcutsOpen}
        snapToGridEnabled={snapToGridEnabled}
        showArtifactDependencies={showArtifactDependencies}
        allArtifactsExpanded={allArtifactsExpanded}
        minimapOpen={minimapOpen}
        onOpenLibraryDrawer={onOpenLibraryDrawer}
        onOpenInspectorDrawer={onOpenInspectorDrawer}
        onUndo={onUndo}
        onRedo={onRedo}
        onToggleDiagnostics={(open) => {
          setDiagnosticFocus(undefined);
          onToggleDiagnostics(open);
        }}
        onToggleShortcuts={onToggleShortcuts}
        onZoomOut={zoomOut}
        onZoomIn={zoomIn}
        onResetZoom={resetZoom}
        onFitView={handleFitView}
        onToggleSnapToGrid={onToggleSnapToGrid}
        onToggleArtifactDependencies={() => setShowArtifactDependencies((visible) => !visible)}
        onToggleAllArtifacts={() => {
          const next = !allArtifactsExpanded;
          setAllArtifactsExpanded(next);
          viewportRef.current
            ?.querySelectorAll<HTMLDetailsElement>('details[data-station-artifacts]')
            .forEach((details) => {
              details.open = next;
            });
          window.requestAnimationFrame(() => measureCanvasGeometry());
        }}
        onToggleMinimap={() => setMinimapOpen((open) => !open)}
        onAutoLayout={onAutoLayout}
      />
      {contextMenu && (
        <CanvasContextMenu
          key={`${contextMenu.kind}-${contextMenu.kind === 'canvas' ? '' : contextMenu.id}-${contextMenu.x}-${contextMenu.y}`}
          x={contextMenu.x}
          y={contextMenu.y}
          items={menuItems}
          onClose={closeContextMenu}
        />
      )}
    </div>
  );
}
