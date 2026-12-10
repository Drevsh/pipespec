import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelLeftOpen, PanelRightOpen } from 'lucide-react';
import type {
  BinaryFileAsset,
  CanvasStation,
  DefinitionKind,
  MarkdownDefinition,
  PipelineEdge,
} from '../types/pipeline';
import type { LintDiagnostic, PipelineLintReport } from '../utils/pipelineLinter';
import { findArtifactDependencies, findArtifactMatches, normalizeArtifactName } from '../utils/artifactContracts';
import { computeTopologicalStages, snapToGrid } from '../utils/workflowGenerator';
import { hasNativeFileDrag } from '../utils/droppedBinaryFiles';
import { DiagnosticsPopover } from './DiagnosticsPopover';
import { ShortcutsPopover } from './ShortcutsPopover';
import {
  PORT_OFFSET_Y,
  STATION_CARD_WIDTH,
  boundsIntersect,
  getStationWidth,
  selectionBounds,
  translateStationPositions,
  zoomAtPoint,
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

export { STATION_CARD_WIDTH };

interface PipelineCanvasProps {
  workflowId: string;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  definitions: MarkdownDefinition[];
  binaryFiles?: BinaryFileAsset[];
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  onMultiSelectionChange?: (stationIds: string[]) => void;
  onSelectStation: (stationId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onMoveStation: (stationId: string, x: number, y: number) => void;
  onResizeStation: (stationId: string, width: number) => void;
  onDropNewStation: (definitionId: string, x: number, y: number) => void;
  onAssignToStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onRemoveFromStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onAssignBinaryFileToStation?: (stationId: string, fileId: string) => void;
  onRemoveBinaryFileFromStation?: (stationId: string, fileId: string) => void;
  onAssignBinaryFileToWorkflow?: (fileId: string) => void;
  onDropBinaryFiles?: (files: File[], stationId: string | null) => void;
  onConnectStations: (sourceId: string, targetId: string) => void;
  onDeleteStation: (stationId: string) => void;
  onDuplicateStation: (stationId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
  onOpenLibrary: () => void;
  onOpenInspector: () => void;
  onAutoLayout: () => void;
  onClearCanvas: () => void;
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

interface SelectionDragState {
  pointerId: number;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

interface PanState {
  pointerStartX: number;
  pointerStartY: number;
  originPanX: number;
  originPanY: number;
}

export function PipelineCanvas({
  workflowId,
  stations,
  edges,
  definitions,
  binaryFiles = [],
  selectedStationId,
  selectedEdgeId,
  onMultiSelectionChange,
  onSelectStation,
  onSelectEdge,
  onMoveStation,
  onResizeStation,
  onDropNewStation,
  onAssignToStation,
  onRemoveFromStation,
  onAssignBinaryFileToStation,
  onRemoveBinaryFileFromStation,
  onAssignBinaryFileToWorkflow,
  onDropBinaryFiles,
  onConnectStations,
  onDeleteStation,
  onDuplicateStation,
  onDeleteEdge,
  onOpenLibrary,
  onOpenInspector,
  onAutoLayout,
  onClearCanvas,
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
  leftSidebarCollapsed = false,
  rightSidebarCollapsed = false,
  onExpandLeftSidebar,
  onExpandRightSidebar,
}: PipelineCanvasProps) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const hasAutoFittedRef = useRef(false);
  const selectionWorkflowRef = useRef(workflowId);

  const [zoom, setZoom] = useState(0.94);
  const [pan, setPan] = useState({ x: 18, y: 18 });
  const [showArtifactDependencies, setShowArtifactDependencies] = useState(false);
  const [artifactTrace, setArtifactTrace] = useState<{ stationId: string; kind: 'input' | 'output'; name: string } | null>(null);
  const [diagnosticFocus, setDiagnosticFocus] = useState<{ id: string; sequence: number } | undefined>();
  const diagnosticSequence = useRef(0);
  const [selectedStationIds, setSelectedStationIds] = useState<Set<string>>(
    () => new Set(selectedStationId ? [selectedStationId] : []),
  );
  const [nodeDrag, setNodeDrag] = useState<NodeDragState | null>(null);
  const [selectionDrag, setSelectionDrag] = useState<SelectionDragState | null>(null);
  const [nodeResize, setNodeResize] = useState<{ stationId: string; width: number } | null>(null);
  const [panDrag, setPanDrag] = useState<PanState | null>(null);
  const [wireDrag, setWireDrag] = useState<WireDragState | null>(null);
  const [clickConnectSourceId, setClickConnectSourceId] = useState<string | null>(null);
  const [dropTargetStationId, setDropTargetStationId] = useState<string | null>(null);
  const [isCanvasDropActive, setIsCanvasDropActive] = useState(false);
  const [externalFilesOver, setExternalFilesOver] = useState(false);
  const [contextMenu, setContextMenu] = useState<
    | { kind: 'canvas'; x: number; y: number }
    | { kind: 'station' | 'edge'; id: string; x: number; y: number }
    | null
  >(null);
  const viewRef = useRef({ zoom, pan });
  viewRef.current = { zoom, pan };

  useEffect(() => {
    onMultiSelectionChange?.([...selectedStationIds]);
  }, [selectedStationIds, onMultiSelectionChange]);

  useEffect(() => {
    if (selectionWorkflowRef.current === workflowId) return;
    selectionWorkflowRef.current = workflowId;
    setSelectedStationIds(new Set(selectedStationId ? [selectedStationId] : []));
  }, [workflowId, selectedStationId]);

  useEffect(() => {
    setSelectedStationIds((previous) => {
      if (!selectedStationId) return previous.size ? new Set() : previous;
      if (previous.has(selectedStationId)) return previous;
      return new Set([selectedStationId]);
    });
  }, [selectedStationId]);

  useEffect(() => {
    const stationIds = new Set(stations.map((station) => station.id));
    setSelectedStationIds((previous) => {
      const remaining = [...previous].filter((id) => stationIds.has(id));
      return remaining.length === previous.size ? previous : new Set(remaining);
    });
  }, [stations]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if ((event.target as Element).closest('[data-canvas-overlay], [data-canvas-scroll]')) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
      const next = zoomAtPoint(viewRef.current.zoom, viewRef.current.pan, {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      }, delta);
      viewRef.current = next;
      setZoom(next.zoom);
      setPan(next.pan);
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, []);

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

  const clientToCanvas = (clientX: number, clientY: number) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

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
      const dx = (e.clientX - nodeDrag.pointerStartX) / zoom;
      const dy = (e.clientY - nodeDrag.pointerStartY) / zoom;
      const rawX = nodeDrag.originX + dx;
      const rawY = nodeDrag.originY + dy;
      const nextX = snapToGridEnabled ? snapToGrid(rawX) : Math.round(rawX);
      const nextY = snapToGridEnabled ? snapToGrid(rawY) : Math.round(rawY);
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
      setSelectionDrag(null);
      setPanDrag(null);
      setWireDrag(null);
      return;
    }

    if (selectionDrag && e.pointerId === selectionDrag.pointerId) {
      const bounds = selectionBounds(selectionDrag.startX, selectionDrag.startY, e.clientX, e.clientY);
      if (bounds.right - bounds.left >= 4 || bounds.bottom - bounds.top >= 4) {
        const matches = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-station-id]'))
          .filter((node) => boundsIntersect(bounds, node.getBoundingClientRect()))
          .map((node) => node.dataset.stationId)
          .filter((id): id is string => Boolean(id));
        if (matches.length) {
          setSelectedStationIds(new Set([...selectedStationIds, ...matches]));
          onSelectStation(matches[matches.length - 1]);
          onSelectEdge(null);
        }
      }
      setSelectionDrag(null);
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

  const handleFitView = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || stations.length === 0) {
      setZoom(1);
      setPan({ x: 24, y: 24 });
      return;
    }
    const portOverhang = 14;
    const minX = Math.min(...stations.map((s) => s.x)) - portOverhang;
    const minY = Math.min(...stations.map((s) => s.y));
    const maxX = Math.max(...stations.map((s) => s.x + getStationWidth(s))) + portOverhang;
    const stationHeights = new Map(
      Array.from(viewportRef.current?.querySelectorAll<HTMLElement>('[data-station-id]') || [])
        .map((node) => [node.dataset.stationId, node.offsetHeight]),
    );
    const maxY = Math.max(...stations.map((s) => s.y + (stationHeights.get(s.id) || 195)));

    const padX = rect.width < 520 ? 52 : 84;
    const padY = rect.height < 600 ? 76 : 96;
    const contentW = Math.max(maxX - minX + padX, 280);
    const contentH = Math.max(maxY - minY + padY, 220);
    const nextZoom = Math.min(
      1.02,
      Math.max(0.35, Math.min(rect.width / contentW, (rect.height - 56) / contentH)),
    );

    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.round((rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom),
      y: Math.round((rect.height - 48 - (maxY - minY) * nextZoom) / 2 - minY * nextZoom),
    });
  }, [stations]);

  useEffect(() => {
    if (hasAutoFittedRef.current || stations.length === 0) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    hasAutoFittedRef.current = true;
    if (rect.width < 820) {
      handleFitView();
    }
  }, [handleFitView, stations.length]);

  useEffect(() => {
    if (!focusRequest) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;

    let targetX: number | null = null;
    let targetY: number | null = null;

    if (focusRequest.stationId) {
      const st = stationMap.get(focusRequest.stationId);
      if (st) {
        targetX = st.x + getStationWidth(st) / 2;
        targetY = st.y + 84;
      }
    } else if (focusRequest.edgeId) {
      const edge = edges.find((e) => e.id === focusRequest.edgeId);
      if (edge) {
        const src = stationMap.get(edge.sourceId);
        const tgt = stationMap.get(edge.targetId);
        if (src && tgt) {
          targetX = (src.x + getStationWidth(src) + tgt.x) / 2;
          targetY = (src.y + tgt.y) / 2 + PORT_OFFSET_Y;
        }
      }
    }

    if (targetX !== null && targetY !== null) {
      setPan({
        x: Math.round(rect.width / 2 - targetX * viewRef.current.zoom),
        y: Math.round(rect.height / 2 - targetY * viewRef.current.zoom),
      });
    }
  }, [focusRequest, stationMap, edges]);

  useEffect(() => {
    if (!zoomCommand) return;
    if (zoomCommand.kind === 'in') {
      setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))));
    } else if (zoomCommand.kind === 'out') {
      setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))));
    } else if (zoomCommand.kind === 'fit') {
      handleFitView();
    }
  }, [zoomCommand, handleFitView]);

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
      if ((e.target as HTMLElement).closest('button')) return;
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
      viewportRef.current?.setPointerCapture(e.pointerId);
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
    if (target.closest('[data-canvas-overlay]')) return;
    const station = target.closest<HTMLElement>('[data-station-id]');
    const edge = target.closest<HTMLElement>('[data-edge-id]');
    const isBackground = target === event.currentTarget || target.getAttribute('data-canvas-bg') === 'true';
    if (!station && !edge && !isBackground) return;
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const position = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    setClickConnectSourceId(null);
    if (station?.dataset.stationId) {
      const id = station.dataset.stationId;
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
      setContextMenu({ kind: 'canvas', ...position });
    }
  };

  let menuItems: CanvasMenuItem[] = [];
  if (contextMenu?.kind === 'canvas') {
    menuItems = [
      { label: 'Undo', action: () => onUndo?.(), disabled: !canUndo || !onUndo },
      { label: 'Redo', action: () => onRedo?.(), disabled: !canRedo || !onRedo },
      { label: 'Fit to view', action: handleFitView },
      { label: 'Auto-layout', action: onAutoLayout, disabled: stations.length === 0 },
      { label: snapToGridEnabled ? 'Disable snap to grid' : 'Enable snap to grid', action: () => onToggleSnapToGrid?.(), disabled: !onToggleSnapToGrid },
      { label: 'Open station library', action: onOpenLibrary },
    ];
  } else if (contextMenu?.kind === 'station') {
    const id = contextMenu.id;
    menuItems = [
      { label: 'Inspect station', action: onOpenInspector },
      { label: 'Duplicate station', action: () => onDuplicateStation(id) },
      { label: 'Start connection', action: () => setClickConnectSourceId(id) },
      { label: 'View diagnostics', action: handleOpenDiagnostics },
      { label: 'Delete station', action: () => onDeleteStation(id) },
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
        <CanvasEdgePaths
          edges={edges}
          stationMap={stationMap}
          selectedEdgeId={selectedEdgeId}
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
              artifactContract={lintReport.artifactContracts[station.id]}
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
          selectedEdgeId={selectedEdgeId}
          onSelectEdge={onSelectEdge}
          onSelectStation={onSelectStation}
        />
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
      {stations.length > 0 && (
        <div data-canvas-overlay="true" className={`absolute top-3 right-3 ${rightSidebarCollapsed ? 'xl:right-28' : ''} z-20 flex gap-1 rounded-md border border-slate-200 bg-white p-1 shadow-xs dark:border-slate-700 dark:bg-slate-900`}>
          <button type="button" className="rounded px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={() => viewportRef.current?.querySelectorAll<HTMLDetailsElement>('details[data-station-artifacts]').forEach((details) => { details.open = true; })}>
            Expand all I/O
          </button>
          <button type="button" className="rounded px-2 py-1 text-xs hover:bg-slate-100 dark:hover:bg-slate-800"
            onClick={() => viewportRef.current?.querySelectorAll<HTMLDetailsElement>('details[data-station-artifacts]').forEach((details) => { details.open = false; })}>
            Collapse all I/O
          </button>
        </div>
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
        onOpenLibraryDrawer={onOpenLibraryDrawer}
        onOpenInspectorDrawer={onOpenInspectorDrawer}
        onUndo={onUndo}
        onRedo={onRedo}
        onToggleDiagnostics={(open) => {
          setDiagnosticFocus(undefined);
          onToggleDiagnostics(open);
        }}
        onToggleShortcuts={onToggleShortcuts}
        onZoomOut={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
        onZoomIn={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
        onFitView={handleFitView}
        onToggleSnapToGrid={onToggleSnapToGrid}
        onToggleArtifactDependencies={() => setShowArtifactDependencies((visible) => !visible)}
        onAutoLayout={onAutoLayout}
        onClearCanvas={onClearCanvas}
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
