import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  FolderPlus,
  Grid2x2,
  Info,
  Keyboard,
  LayoutGrid,
  Maximize2,
  Minus,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
  Redo2,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type {
  CanvasStation,
  DefinitionKind,
  MarkdownDefinition,
  PipelineEdge,
} from '../types/pipeline';
import type { LintDiagnostic, PipelineLintReport } from '../utils/pipelineLinter';
import {
  computeTopologicalStages,
  formatEdgeSummary,
  snapToGrid,
} from '../utils/workflowGenerator';
import { DiagnosticsPopover } from './DiagnosticsPopover';
import { ShortcutsPopover } from './ShortcutsPopover';

export const STATION_CARD_WIDTH = 236;
const PORT_OFFSET_Y = 56;

interface PipelineCanvasProps {
  stations: CanvasStation[];
  edges: PipelineEdge[];
  definitions: MarkdownDefinition[];
  selectedStationId: string | null;
  selectedEdgeId: string | null;
  onSelectStation: (stationId: string | null) => void;
  onSelectEdge: (edgeId: string | null) => void;
  onMoveStation: (stationId: string, x: number, y: number) => void;
  onDropNewStation: (definitionId: string, x: number, y: number) => void;
  onAssignToStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onRemoveFromStation: (stationId: string, defId: string, kind: 'agent' | 'skill') => void;
  onConnectStations: (sourceId: string, targetId: string) => void;
  onDeleteStation: (stationId: string) => void;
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

interface WireDragState {
  sourceId: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

interface NodeDragState {
  stationId: string;
  pointerStartX: number;
  pointerStartY: number;
  originX: number;
  originY: number;
}

interface PanState {
  pointerStartX: number;
  pointerStartY: number;
  originPanX: number;
  originPanY: number;
}

function buildEdgeGeometry(x1: number, y1: number, x2: number, y2: number): {
  path: string;
  labelX: number;
  labelY: number;
} {
  if (x2 >= x1 + 24) {
    const dx = Math.max((x2 - x1) * 0.45, 52);
    return {
      path: `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`,
      labelX: (x1 + x2) / 2,
      labelY: (y1 + y2) / 2 - 14,
    };
  }
  const midX = (x1 + x2) / 2;
  const loopOut = 44;

  // Same-row backward feedback / retry loop: route smoothly underneath both cards
  if (Math.abs(y2 - y1) < 120) {
    const underY = Math.max(y1, y2) + 156;
    return {
      path: `M ${x1} ${y1} C ${x1 + loopOut} ${y1}, ${x1 + loopOut} ${underY}, ${midX} ${underY} S ${x2 - loopOut} ${y2}, ${x2} ${y2}`,
      labelX: midX,
      labelY: underY,
    };
  }

  // Tiered wrap-around S-curve between rows so wire never cuts through cards
  const midY = (y1 + y2) / 2;
  return {
    path: `M ${x1} ${y1} C ${x1 + loopOut} ${y1}, ${x1 + loopOut} ${midY}, ${midX} ${midY} S ${x2 - loopOut} ${y2}, ${x2} ${y2}`,
    labelX: midX,
    labelY: midY - 12,
  };
}

export function PipelineCanvas({
  stations,
  edges,
  definitions,
  selectedStationId,
  selectedEdgeId,
  onSelectStation,
  onSelectEdge,
  onMoveStation,
  onDropNewStation,
  onAssignToStation,
  onRemoveFromStation,
  onConnectStations,
  onDeleteStation,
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

  const [zoom, setZoom] = useState(0.94);
  const [pan, setPan] = useState({ x: 18, y: 18 });
  const [nodeDrag, setNodeDrag] = useState<NodeDragState | null>(null);
  const [panDrag, setPanDrag] = useState<PanState | null>(null);
  const [wireDrag, setWireDrag] = useState<WireDragState | null>(null);
  const [clickConnectSourceId, setClickConnectSourceId] = useState<string | null>(null);
  const [dropTargetStationId, setDropTargetStationId] = useState<string | null>(null);
  const [isCanvasDropActive, setIsCanvasDropActive] = useState(false);

  const defMap = useMemo(
    () => new Map(definitions.map((d) => [d.id, d])),
    [definitions],
  );

  const stationMap = useMemo(
    () => new Map(stations.map((s) => [s.id, s])),
    [stations],
  );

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
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = { dist: Math.max(dist, 1), zoom };
      setPanDrag(null);
      setNodeDrag(null);
      return;
    }

    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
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

    if (nodeDrag) {
      const dx = (e.clientX - nodeDrag.pointerStartX) / zoom;
      const dy = (e.clientY - nodeDrag.pointerStartY) / zoom;
      const rawX = nodeDrag.originX + dx;
      const rawY = nodeDrag.originY + dy;
      onMoveStation(
        nodeDrag.stationId,
        snapToGridEnabled ? snapToGrid(rawX) : Math.round(rawX),
        snapToGridEnabled ? snapToGrid(rawY) : Math.round(rawY),
      );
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

    if (wireDrag) {
      // Check if pointer released over another station card or input port
      const el = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
      const targetStationEl = el?.closest('[data-station-id]') as HTMLElement | null;
      const targetId = targetStationEl?.dataset.stationId;
      if (targetId && targetId !== wireDrag.sourceId) {
        onConnectStations(wireDrag.sourceId, targetId);
        setClickConnectSourceId(null);
      } else {
        // If user barely moved pointer, treat as tap-to-connect start!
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
      setNodeDrag(null);
      onEndStationDrag?.();
    }

    if (panDrag) {
      setPanDrag(null);
    }
  };

  // Extract dragged definition payload reliably across browsers and iframes
  const extractDragPayload = (
    e: React.DragEvent,
  ): { id: string; kind: DefinitionKind } | null => {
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
        (kind === 'station' || kind === 'agent' || kind === 'skill' || kind === 'workflow')
      ) {
        return { id, kind };
      }
    }
    if (draggingDefinition) {
      return { id: draggingDefinition.id, kind: draggingDefinition.kind };
    }
    return null;
  };

  const isPipeSpecDragEvent = (e: React.DragEvent): boolean => {
    if (draggingDefinition) return true;
    const types = Array.from(e.dataTransfer.types || []);
    return (
      types.includes('application/x-pipespec-def') ||
      types.includes('text/plain')
    );
  };

  const isDraggingAssignable =
    draggingDefinition?.kind === 'agent' || draggingDefinition?.kind === 'skill';

  // HTML5 Drag & Drop on Canvas (for dropping new Stations, with station hit-test fallback for skills/agents)
  const handleCanvasDragOver = (e: React.DragEvent) => {
    if (isPipeSpecDragEvent(e)) {
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (!isDraggingAssignable) {
        setIsCanvasDropActive(true);
      }
    }
  };

  const handleCanvasDragLeave = (e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsCanvasDropActive(false);
      setDropTargetStationId(null);
    }
  };

  const handleCanvasDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsCanvasDropActive(false);
    setDropTargetStationId(null);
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

    // Fallback: if skill/agent was dropped right on a station border/port, assign to that station
    if (payload.kind === 'agent' || payload.kind === 'skill') {
      const hitStation = stations.find(
        (s) =>
          pt.x >= s.x - 16 &&
          pt.x <= s.x + STATION_CARD_WIDTH + 16 &&
          pt.y >= s.y - 12 &&
          pt.y <= s.y + 230,
      );
      if (hitStation) {
        onAssignToStation(hitStation.id, payload.id, payload.kind);
        onSelectStation(hitStation.id);
      }
    }
  };

  // Drop skill or agent onto a specific Station node
  const handleStationDragEnter = (e: React.DragEvent, stationId: string) => {
    if (isPipeSpecDragEvent(e)) {
      e.preventDefault();
      e.stopPropagation();
      setDropTargetStationId(stationId);
    }
  };

  const handleStationDragOver = (e: React.DragEvent, stationId: string) => {
    if (isPipeSpecDragEvent(e)) {
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      setDropTargetStationId(stationId);
    }
  };

  const handleStationDragLeave = (e: React.DragEvent, stationId: string) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setDropTargetStationId((curr) => (curr === stationId ? null : curr));
    }
  };

  const handleStationDrop = (e: React.DragEvent, stationId: string) => {
    e.preventDefault();
    e.stopPropagation();
    setDropTargetStationId(null);
    setIsCanvasDropActive(false);
    const payload = extractDragPayload(e);
    onDragEndDefinition?.();
    if (!payload) return;

    if (payload.kind === 'agent' || payload.kind === 'skill') {
      onAssignToStation(stationId, payload.id, payload.kind);
      onSelectStation(stationId);
    } else if (payload.kind === 'station') {
      const pt = clientToCanvas(e.clientX, e.clientY);
      onDropNewStation(
        payload.id,
        Math.max(24, Math.round(pt.x - STATION_CARD_WIDTH / 2)),
        Math.max(24, Math.round(pt.y - 40)),
      );
    }
  };

  const handleFitView = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || stations.length === 0) {
      setZoom(1);
      setPan({ x: 24, y: 24 });
      return;
    }
    const minX = Math.min(...stations.map((s) => s.x));
    const minY = Math.min(...stations.map((s) => s.y));
    const maxX = Math.max(...stations.map((s) => s.x + STATION_CARD_WIDTH));
    const maxY = Math.max(...stations.map((s) => s.y + 195));

    const padX = rect.width < 520 ? 32 : 84;
    const padY = rect.height < 600 ? 72 : 96;
    const contentW = Math.max(maxX - minX + padX, 280);
    const contentH = Math.max(maxY - minY + padY, 220);
    const nextZoom = Math.min(
      1.02,
      Math.max(0.38, Math.min(rect.width / contentW, (rect.height - 56) / contentH)),
    );

    setZoom(Number(nextZoom.toFixed(2)));
    setPan({
      x: Math.round((rect.width - (maxX - minX) * nextZoom) / 2 - minX * nextZoom),
      y: Math.round((rect.height - 48 - (maxY - minY) * nextZoom) / 2 - minY * nextZoom),
    });
  }, [stations]);

  // Auto-fit on narrow mobile/tablet viewports on initial mount so pipeline is fully visible
  useEffect(() => {
    if (hasAutoFittedRef.current || stations.length === 0) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    hasAutoFittedRef.current = true;
    if (rect.width < 820) {
      handleFitView();
    }
  }, [handleFitView, stations.length]);

  // Center viewport on station or edge requested by Diagnostics jump-to-issue
  useEffect(() => {
    if (!focusRequest) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;

    let targetX: number | null = null;
    let targetY: number | null = null;

    if (focusRequest.stationId) {
      const st = stationMap.get(focusRequest.stationId);
      if (st) {
        targetX = st.x + STATION_CARD_WIDTH / 2;
        targetY = st.y + 84;
      }
    } else if (focusRequest.edgeId) {
      const edge = edges.find((e) => e.id === focusRequest.edgeId);
      if (edge) {
        const src = stationMap.get(edge.sourceId);
        const tgt = stationMap.get(edge.targetId);
        if (src && tgt) {
          targetX = (src.x + STATION_CARD_WIDTH + tgt.x) / 2;
          targetY = (src.y + tgt.y) / 2 + PORT_OFFSET_Y;
        }
      }
    }

    if (targetX !== null && targetY !== null) {
      setPan({
        x: Math.round(rect.width / 2 - targetX * zoom),
        y: Math.round(rect.height / 2 - targetY * zoom),
      });
    }
  }, [focusRequest, stationMap, edges, zoom]);

  // Execute keyboard zoom / fit commands cleanly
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

  const startWireFromOutput = (e: React.PointerEvent, station: CanvasStation) => {
    e.stopPropagation();
    const startX = station.x + STATION_CARD_WIDTH;
    const startY = station.y + PORT_OFFSET_Y;
    setWireDrag({
      sourceId: station.id,
      startX,
      startY,
      currentX: startX,
      currentY: startY,
    });
    viewportRef.current?.setPointerCapture(e.pointerId);
  };

  const handleInputPortClick = (e: React.MouseEvent, targetStationId: string) => {
    e.stopPropagation();
    if (clickConnectSourceId && clickConnectSourceId !== targetStationId) {
      onConnectStations(clickConnectSourceId, targetStationId);
      setClickConnectSourceId(null);
    } else {
      onSelectStation(targetStationId);
    }
  };

  return (
    <div
      ref={viewportRef}
      data-testid="pipeline-canvas"
      data-canvas-bg="true"
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={handleCanvasPointerMove}
      onPointerUp={handleCanvasPointerUp}
      onPointerCancel={handleCanvasPointerUp}
      onDragOver={handleCanvasDragOver}
      onDragLeave={handleCanvasDragLeave}
      onDrop={handleCanvasDrop}
      className={`relative flex-1 overflow-hidden canvas-dot-grid bg-slate-50 dark:bg-slate-950 select-none touch-none ${
        panDrag ? 'cursor-grabbing' : 'cursor-default'
      } ${isCanvasDropActive ? 'ring-2 ring-inset ring-blue-500/60' : ''}`}
    >
      {/* Desktop Edge Triggers for Collapsed Sidebars (xl+) */}
      {leftSidebarCollapsed && onExpandLeftSidebar && (
        <button
          type="button"
          data-testid="expand-left-sidebar"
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
              Drag a station from the left library onto this canvas, drop AI agents and skills onto
              each station, and drag between output and input ports to wire the workflow.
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
        {/* SVG Edges Layer */}
        <svg
          className="absolute overflow-visible pointer-events-none"
          style={{ left: 0, top: 0, width: 1, height: 1 }}
        >
          <defs>
            <marker
              id="edge-arrow"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#94A3B8' : '#64748B'} />
            </marker>
            <marker
              id="edge-arrow-selected"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#60A5FA' : '#1D4ED8'} />
            </marker>
            <marker
              id="edge-arrow-pass"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#34D399' : '#16A34A'} />
            </marker>
            <marker
              id="edge-arrow-fail"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#F87171' : '#DC2626'} />
            </marker>
            <marker
              id="edge-arrow-retry"
              markerWidth="8"
              markerHeight="8"
              refX="7"
              refY="4"
              orient="auto"
            >
              <path d="M 0 0.5 L 7.5 4 L 0 7.5 z" fill={isDark ? '#FBBF24' : '#D97706'} />
            </marker>
          </defs>

          {edges.map((edge) => {
            const source = stationMap.get(edge.sourceId);
            const target = stationMap.get(edge.targetId);
            if (!source || !target) return null;

            const x1 = source.x + STATION_CARD_WIDTH;
            const y1 = source.y + PORT_OFFSET_Y;
            const x2 = target.x;
            const y2 = target.y + PORT_OFFSET_Y;
            const { path: pathD } = buildEdgeGeometry(x1, y1, x2, y2);
            const isSelected = selectedEdgeId === edge.id;
            const cond = edge.conditionType || 'default';

            let strokeColor = isDark ? '#94A3B8' : '#64748B';
            let markerUrl = 'url(#edge-arrow)';
            if (isSelected) {
              strokeColor = isDark ? '#60A5FA' : '#1D4ED8';
              markerUrl = 'url(#edge-arrow-selected)';
            } else if (cond === 'on-pass') {
              strokeColor = isDark ? '#34D399' : '#16A34A';
              markerUrl = 'url(#edge-arrow-pass)';
            } else if (cond === 'on-fail') {
              strokeColor = isDark ? '#F87171' : '#DC2626';
              markerUrl = 'url(#edge-arrow-fail)';
            } else if (cond === 'retry') {
              strokeColor = isDark ? '#FBBF24' : '#D97706';
              markerUrl = 'url(#edge-arrow-retry)';
            }

            return (
              <g key={edge.id} data-testid={`edge-${edge.id}`}>
                {/* Invisible thick hit target */}
                <path
                  d={pathD}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={18}
                  className="pointer-events-auto cursor-pointer"
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectEdge(edge.id);
                    onSelectStation(null);
                  }}
                />
                {/* Visible Bezier edge */}
                <path
                  d={pathD}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isSelected ? 2.5 : 1.85}
                  strokeDasharray={cond === 'retry' ? '6 4' : undefined}
                  markerEnd={markerUrl}
                  className="pointer-events-none transition-colors"
                />
              </g>
            );
          })}

          {/* Live in-progress connection wire */}
          {wireDrag && (
            <path
              d={
                buildEdgeGeometry(
                  wireDrag.startX,
                  wireDrag.startY,
                  wireDrag.currentX,
                  wireDrag.currentY,
                ).path
              }
              fill="none"
              stroke={isDark ? '#60A5FA' : '#1D4ED8'}
              strokeWidth={2}
              strokeDasharray="6 4"
              markerEnd="url(#edge-arrow-selected)"
            />
          )}
        </svg>

        {/* Station Nodes Layer */}
        {stations.map((station) => {
          const def = defMap.get(station.definitionId);
          const assignedAgents = station.agentIds
            .map((id) => defMap.get(id))
            .filter((d): d is MarkdownDefinition => Boolean(d));
          const assignedSkills = station.skillIds
            .map((id) => defMap.get(id))
            .filter((d): d is MarkdownDefinition => Boolean(d));
          const isSelected = selectedStationId === station.id;
          const isHighlighted = highlightedStationId === station.id;
          const stationLintSeverity = lintReport.stationSeverity[station.id];
          const isDropTarget =
            dropTargetStationId === station.id || touchDropTargetStationId === station.id;
          const isConnectTargetCandidate =
            Boolean(clickConnectSourceId) && clickConnectSourceId !== station.id;
          const orderNum = stageIndexByStationId.get(station.id) || 0;

          return (
            <div
              key={station.id}
              data-station-id={station.id}
              data-testid={`station-node-${station.id}`}
              style={{
                transform: `translate(${station.x}px, ${station.y}px)`,
                width: `${STATION_CARD_WIDTH}px`,
              }}
              onDragEnter={(e) => handleStationDragEnter(e, station.id)}
              onDragOver={(e) => handleStationDragOver(e, station.id)}
              onDragLeave={(e) => handleStationDragLeave(e, station.id)}
              onDrop={(e) => handleStationDrop(e, station.id)}
              onClick={(e) => {
                e.stopPropagation();
                if (clickConnectSourceId && clickConnectSourceId !== station.id) {
                  onConnectStations(clickConnectSourceId, station.id);
                  setClickConnectSourceId(null);
                  return;
                }
                onSelectStation(station.id);
                onSelectEdge(null);
              }}
              className={`absolute top-0 left-0 rounded-lg border transition-all ${
                isDropTarget
                  ? 'bg-blue-50/70 dark:bg-blue-950/80 border-blue-600 dark:border-blue-400 ring-2 ring-blue-500/40 shadow-md'
                  : isHighlighted
                    ? 'bg-white dark:bg-slate-900 border-amber-500 dark:border-amber-400 ring-4 ring-amber-500/35 shadow-md'
                    : isDraggingAssignable
                      ? 'bg-white dark:bg-slate-900 border-dashed border-blue-400 dark:border-blue-500 shadow-xs'
                      : isSelected
                        ? 'bg-white dark:bg-slate-900 border-blue-700 dark:border-blue-500 ring-2 ring-blue-700/20 dark:ring-blue-500/30 shadow-sm'
                        : isConnectTargetCandidate
                          ? 'bg-white dark:bg-slate-900 border-blue-400 dark:border-blue-500 hover:border-blue-600 shadow-xs'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 shadow-xs'
              }`}
            >
              {/* Input Port (Left — 44px touch hitbox with 20px visual ring) */}
              <button
                type="button"
                aria-label={`Input port for ${station.label}`}
                title="Connect incoming edge here"
                onClick={(e) => handleInputPortClick(e, station.id)}
                style={{ top: `${PORT_OFFSET_Y - 22}px` }}
                className="group/port absolute -left-[22px] w-11 h-11 flex items-center justify-center touch-none focus-visible:outline-none"
              >
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-transform group-focus-visible/port:ring-2 group-focus-visible/port:ring-blue-600 ${
                    isConnectTargetCandidate
                      ? 'bg-blue-700 dark:bg-blue-500 border-white dark:border-slate-900 scale-110'
                      : 'bg-white dark:bg-slate-900 border-slate-400 dark:border-slate-500 group-hover/port:border-blue-700 dark:group-hover/port:border-blue-400 group-hover/port:scale-110'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current text-slate-400 dark:text-slate-400" />
                </span>
              </button>

              {/* Output Port (Right — 44px touch hitbox with 20px visual ring) */}
              <button
                type="button"
                aria-label={`Output port for ${station.label}`}
                title="Drag to another station or tap to connect"
                onPointerDown={(e) => startWireFromOutput(e, station)}
                onClick={(e) => e.stopPropagation()}
                style={{ top: `${PORT_OFFSET_Y - 22}px` }}
                className="group/port absolute -right-[22px] w-11 h-11 flex items-center justify-center cursor-crosshair touch-none focus-visible:outline-none"
              >
                <span
                  className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-transform group-focus-visible/port:ring-2 group-focus-visible/port:ring-blue-600 ${
                    clickConnectSourceId === station.id || wireDrag?.sourceId === station.id
                      ? 'bg-blue-700 dark:bg-blue-500 border-white dark:border-slate-900 scale-110'
                      : 'bg-white dark:bg-slate-900 border-blue-700 dark:border-blue-400 group-hover/port:bg-blue-700 dark:group-hover/port:bg-blue-500 group-hover/port:scale-110'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-700 dark:bg-blue-400 group-hover/port:bg-white" />
                </span>
              </button>

              {/* Draggable Station Header */}
              <div
                onPointerDown={(e) => {
                  if ((e.target as HTMLElement).closest('button')) return;
                  e.stopPropagation();
                  onSelectStation(station.id);
                  onSelectEdge(null);
                  onBeginStationDrag?.();
                  setNodeDrag({
                    stationId: station.id,
                    pointerStartX: e.clientX,
                    pointerStartY: e.clientY,
                    originX: station.x,
                    originY: station.y,
                  });
                  viewportRef.current?.setPointerCapture(e.pointerId);
                }}
                className="px-3.5 pt-3 pb-2.5 cursor-move touch-none"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono tabular-nums text-[11px] font-medium text-slate-400 dark:text-slate-500">
                        {String(orderNum).padStart(2, '0')}
                      </span>
                      <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {station.label}
                      </h3>
                      {stationLintSeverity === 'error' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDiagnostics(true);
                          }}
                          title="Pipeline error on this station — click to open diagnostics"
                          aria-label={`Pipeline error on ${station.label}`}
                          className="shrink-0 text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300"
                        >
                          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {stationLintSeverity === 'warning' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDiagnostics(true);
                          }}
                          title="Pipeline warning on this station — click to open diagnostics"
                          aria-label={`Pipeline warning on ${station.label}`}
                          className="shrink-0 text-amber-600 dark:text-amber-400 hover:text-amber-700 dark:hover:text-amber-300"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                      {stationLintSeverity === 'info' && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleDiagnostics(true);
                          }}
                          title="Info notice on this station — click to open diagnostics"
                          aria-label={`Info notice on ${station.label}`}
                          className="shrink-0 text-sky-600 dark:text-sky-400 hover:text-sky-700 dark:hover:text-sky-300"
                        >
                          <Info className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {def ? `stations/${def.filename}` : 'Custom station'}
                    </p>
                  </div>

                  <button
                    type="button"
                    aria-label={`Remove station ${station.label}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteStation(station.id);
                    }}
                    className="p-1 text-slate-300 dark:text-slate-600 hover:text-red-600 dark:hover:text-red-400 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {/* Station Assignments Body */}
              <div className="px-3.5 py-2.5 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs">
                {/* Assigned Agents */}
                <div>
                  <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1">
                    AI Agents
                  </div>
                  {assignedAgents.length === 0 ? (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                      Inherits workflow agents
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {assignedAgents.map((agent) => (
                        <li
                          key={agent.id}
                          className="flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200"
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <Bot className="w-3 h-3 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                            <span className="truncate font-medium">{agent.name}</span>
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove agent ${agent.name} from ${station.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveFromStation(station.id, agent.id, 'agent');
                            }}
                            className="text-slate-300 dark:text-slate-600 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Assigned Skills */}
                <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="text-[11px] font-medium text-slate-400 dark:text-slate-500 mb-1">
                    Skills
                  </div>
                  {assignedSkills.length === 0 ? (
                    <p className="text-[11px] text-slate-400 dark:text-slate-500 italic">
                      Drop skills here to assign
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {assignedSkills.map((skill) => (
                        <li
                          key={skill.id}
                          className="flex items-center justify-between gap-1.5 text-slate-700 dark:text-slate-200"
                        >
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <Sparkles className="w-3 h-3 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                            <span className="truncate font-medium">{skill.name}</span>
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove skill ${skill.name} from ${station.label}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              onRemoveFromStation(station.id, skill.id, 'skill');
                            }}
                            className="text-slate-300 dark:text-slate-600 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                          >
                            <X className="w-3 h-3" aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {isDropTarget && (
                  <div className="pt-1.5 border-t border-blue-200 dark:border-blue-800 text-[11px] font-semibold text-blue-700 dark:text-blue-300">
                    Release to assign{' '}
                    {draggingDefinition ? draggingDefinition.name : 'definition'} to{' '}
                    {station.label}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Edge Labels Layer (rendered above nodes so labels never clip behind cards) */}
        {edges.map((edge) => {
          const summary = formatEdgeSummary(edge);
          if (!summary) return null;
          const source = stationMap.get(edge.sourceId);
          const target = stationMap.get(edge.targetId);
          if (!source || !target) return null;

          const x1 = source.x + STATION_CARD_WIDTH;
          const y1 = source.y + PORT_OFFSET_Y;
          const x2 = target.x;
          const y2 = target.y + PORT_OFFSET_Y;
          const { labelX, labelY } = buildEdgeGeometry(x1, y1, x2, y2);
          const isSelected = selectedEdgeId === edge.id;
          const cond = edge.conditionType || 'default';

          let badgeClasses =
            'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-slate-400 dark:hover:border-slate-500';
          if (isSelected) {
            badgeClasses =
              'bg-blue-50 dark:bg-blue-950 border-blue-600 dark:border-blue-400 text-blue-800 dark:text-blue-200 font-medium';
          } else if (cond === 'on-pass') {
            badgeClasses =
              'bg-emerald-50 dark:bg-emerald-950/90 border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-200';
          } else if (cond === 'on-fail') {
            badgeClasses =
              'bg-red-50 dark:bg-red-950/90 border-red-300 dark:border-red-700 text-red-800 dark:text-red-200';
          } else if (cond === 'retry') {
            badgeClasses =
              'bg-amber-50 dark:bg-amber-950/90 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200';
          } else if (edge.requiresApproval) {
            badgeClasses =
              'bg-blue-50/90 dark:bg-blue-950/80 border-blue-300 dark:border-blue-700 text-blue-800 dark:text-blue-200';
          }

          return (
            <button
              key={`label-${edge.id}`}
              type="button"
              data-testid={`edge-label-${edge.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectEdge(edge.id);
                onSelectStation(null);
              }}
              style={{
                transform: `translate(${labelX}px, ${labelY}px) translate(-50%, -50%)`,
              }}
              className={`absolute top-0 left-0 inline-flex items-center gap-1 px-2 py-0.5 rounded border font-mono text-[10.5px] whitespace-nowrap transition-colors shadow-2xs ${badgeClasses}`}
            >
              {cond === 'retry' && (
                <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
              {edge.requiresApproval && (
                <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
              <span>{summary}</span>
            </button>
          );
        })}
      </div>

      {/* Diagnostics & Shortcuts Popovers */}
      {diagnosticsOpen && (
        <DiagnosticsPopover
          report={lintReport}
          onSelectDiagnostic={onFocusLintTarget}
          onClose={() => onToggleDiagnostics(false)}
        />
      )}

      {shortcutsOpen && (
        <ShortcutsPopover onClose={() => onToggleShortcuts(false)} />
      )}

      {/* Responsive Bottom Canvas Controls Bar */}
      <div className="absolute bottom-3 inset-x-3 xl:inset-x-4 xl:bottom-4 z-20 flex items-center justify-between gap-2 pointer-events-none">
        {/* Left group: Mobile Drawer Triggers + Desktop Undo/Redo & Diagnostics */}
        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          {(onOpenLibraryDrawer || onOpenInspectorDrawer) && (
            <div className="xl:hidden flex items-center gap-1.5">
              {onOpenLibraryDrawer && (
                <button
                  type="button"
                  onClick={onOpenLibraryDrawer}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500 rounded-md shadow-sm transition-colors whitespace-nowrap"
                >
                  <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  Library
                </button>
              )}
              {onOpenInspectorDrawer && (
                <button
                  type="button"
                  onClick={onOpenInspectorDrawer}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md shadow-sm transition-colors whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" aria-hidden="true" />
                  <span className="hidden xs:inline">
                    {selectedStationId
                      ? 'Inspect'
                      : selectedEdgeId
                        ? 'Edge'
                        : 'Settings'}
                  </span>
                </button>
              )}
            </div>
          )}

          {/* Undo / Redo + Diagnostics cluster */}
          <div className="flex items-center gap-0.5 sm:gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md shadow-xs">
            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label={undoLabel ? `Undo: ${undoLabel}` : 'Undo'}
              title={undoLabel ? `Undo: ${undoLabel} (Ctrl+Z)` : 'Nothing to undo (Ctrl+Z)'}
              className="min-w-[30px] min-h-[30px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              disabled={!canRedo}
              onClick={onRedo}
              aria-label={redoLabel ? `Redo: ${redoLabel}` : 'Redo'}
              title={redoLabel ? `Redo: ${redoLabel} (Ctrl+Shift+Z)` : 'Nothing to redo (Ctrl+Shift+Z)'}
              className="min-w-[30px] min-h-[30px] sm:min-w-0 sm:min-h-0 p-1.5 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35 disabled:hover:bg-transparent rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
            <button
              type="button"
              data-testid="diagnostics-toggle"
              aria-expanded={diagnosticsOpen}
              aria-label={`Pipeline diagnostics: ${lintReport.errorCount} errors, ${lintReport.warningCount} warnings, ${lintReport.infoCount} info`}
              title="Toggle pipeline diagnostics"
              onClick={() => onToggleDiagnostics()}
              className={`min-h-[30px] sm:min-h-0 inline-flex items-center gap-1.5 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                diagnosticsOpen
                  ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {lintReport.errorCount === 0 &&
              lintReport.warningCount === 0 &&
              lintReport.infoCount === 0 ? (
                <>
                  <CheckCircle2
                    className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="hidden sm:inline font-mono tabular-nums text-[11px] text-emerald-700 dark:text-emerald-400">
                    0 issues
                  </span>
                </>
              ) : (
                <>
                  {lintReport.errorCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-semibold text-red-600 dark:text-red-400">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {lintReport.errorCount}
                    </span>
                  )}
                  {lintReport.warningCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {lintReport.warningCount}
                    </span>
                  )}
                  {lintReport.infoCount > 0 && (
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                      <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      {lintReport.infoCount}
                    </span>
                  )}
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right group: Zoom / Fit / Layout / Clear / Shortcuts */}
        <div className="flex items-center gap-0.5 sm:gap-1 p-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-md shadow-xs pointer-events-auto">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))))}
            aria-label="Zoom out"
            title="Zoom out (-)"
            className="hidden sm:inline-flex p-1.5 items-center justify-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
          >
            <Minus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <span className="hidden sm:inline-block px-1.5 font-mono tabular-nums text-xs text-slate-700 dark:text-slate-300 min-w-[44px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
            aria-label="Zoom in"
            title="Zoom in (=)"
            className="hidden sm:inline-flex p-1.5 items-center justify-center text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <div className="hidden sm:block w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
          <button
            type="button"
            onClick={handleFitView}
            aria-label="Fit pipeline to view"
            title="Fit to view (0)"
            className="min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Fit</span>
          </button>
          {onToggleSnapToGrid && (
            <button
              type="button"
              data-testid="snap-grid-toggle"
              aria-pressed={snapToGridEnabled}
              onClick={onToggleSnapToGrid}
              aria-label={snapToGridEnabled ? 'Disable snap to grid' : 'Enable snap to grid'}
              title={
                snapToGridEnabled
                  ? 'Snap to 24px grid enabled (G)'
                  : 'Snap to 24px grid disabled (G)'
              }
              className={`min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                snapToGridEnabled
                  ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-800 dark:text-blue-200'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Grid2x2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden lg:inline">Snap</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAutoLayout}
            aria-label="Auto-layout stations"
            title="Auto-layout stations left to right"
            className="min-h-[30px] sm:min-h-0 inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded transition-colors whitespace-nowrap"
          >
            <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
            <span className="hidden md:inline">Auto-layout</span>
          </button>
          <div className="hidden sm:block w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
          <button
            type="button"
            onClick={onClearCanvas}
            aria-label="Clear canvas"
            title="Remove all stations and edges from canvas"
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded transition-colors whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            Clear
          </button>
          <div className="hidden sm:block w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" aria-hidden="true" />
          <button
            type="button"
            data-testid="shortcuts-toggle"
            aria-expanded={shortcutsOpen}
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts (?)"
            onClick={() => onToggleShortcuts()}
            className={`hidden sm:inline-flex items-center justify-center p-1.5 rounded transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
              shortcutsOpen
                ? 'bg-blue-50 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
