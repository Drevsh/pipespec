import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { CanvasStation, PipelineEdge } from '../../types/pipeline';
import { getStationWidth, PORT_OFFSET_Y, zoomAtPoint } from './canvasGeometry';

export interface PanState {
  pointerStartX: number;
  pointerStartY: number;
  originPanX: number;
  originPanY: number;
}

interface UseCanvasViewportArgs {
  viewportRef: RefObject<HTMLDivElement | null>;
  stations: CanvasStation[];
  edges: PipelineEdge[];
  stationMap: Map<string, CanvasStation>;
  focusRequest: { stationId?: string; edgeId?: string; nonce: number } | null;
  zoomCommand: { kind: 'in' | 'out' | 'fit'; nonce: number } | null;
}

export function useCanvasViewport({
  viewportRef,
  stations,
  edges,
  stationMap,
  focusRequest,
  zoomCommand,
}: UseCanvasViewportArgs) {
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef<{ dist: number; zoom: number } | null>(null);
  const hasAutoFittedRef = useRef(false);
  const handledFocusRef = useRef<typeof focusRequest>(null);
  const handledZoomRef = useRef<typeof zoomCommand>(null);

  const [zoom, setZoom] = useState(0.94);
  const [pan, setPan] = useState({ x: 18, y: 18 });
  const [panDrag, setPanDrag] = useState<PanState | null>(null);
  const viewRef = useRef({ zoom, pan });
  viewRef.current = { zoom, pan };

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const onWheel = (event: WheelEvent) => {
      if ((event.target as Element).closest('[data-canvas-overlay], [data-canvas-scroll]')) return;
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const delta =
        event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? rect.height : 1);
      const next = zoomAtPoint(
        viewRef.current.zoom,
        viewRef.current.pan,
        {
          x: event.clientX - rect.left,
          y: event.clientY - rect.top,
        },
        delta,
      );
      viewRef.current = next;
      setZoom(next.zoom);
      setPan(next.pan);
    };
    viewport.addEventListener('wheel', onWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', onWheel);
  }, [viewportRef]);

  const clientToCanvas = useCallback(
    (clientX: number, clientY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return {
        x: (clientX - rect.left - pan.x) / zoom,
        y: (clientY - rect.top - pan.y) / zoom,
      };
    },
    [viewportRef, pan.x, pan.y, zoom],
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
      Array.from(viewportRef.current?.querySelectorAll<HTMLElement>('[data-station-id]') || []).map(
        (node) => [node.dataset.stationId, node.offsetHeight],
      ),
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
  }, [viewportRef, stations]);

  useEffect(() => {
    if (hasAutoFittedRef.current || stations.length === 0) return;
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    hasAutoFittedRef.current = true;
    if (rect.width < 820) {
      handleFitView();
    }
  }, [viewportRef, handleFitView, stations.length]);

  useEffect(() => {
    if (!focusRequest || handledFocusRef.current === focusRequest) return;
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
      handledFocusRef.current = focusRequest;
      setPan({
        x: Math.round(rect.width / 2 - targetX * viewRef.current.zoom),
        y: Math.round(rect.height / 2 - targetY * viewRef.current.zoom),
      });
    }
  }, [viewportRef, focusRequest, stationMap, edges]);

  useEffect(() => {
    if (!zoomCommand || handledZoomRef.current === zoomCommand) return;
    handledZoomRef.current = zoomCommand;
    if (zoomCommand.kind === 'in') {
      setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))));
    } else if (zoomCommand.kind === 'out') {
      setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2))));
    } else if (zoomCommand.kind === 'fit') {
      handleFitView();
    }
  }, [zoomCommand, handleFitView]);

  const zoomIn = useCallback(
    () => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2)))),
    [],
  );
  const zoomOut = useCallback(
    () => setZoom((z) => Math.max(0.35, Number((z - 0.1).toFixed(2)))),
    [],
  );
  const resetZoom = useCallback(() => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) {
      setZoom(1);
      return;
    }
    const { zoom: currentZoom, pan: currentPan } = viewRef.current;
    if (currentZoom === 1) return;
    const centerX = rect.width / 2;
    const centerY = rect.height / 2;
    const worldX = (centerX - currentPan.x) / currentZoom;
    const worldY = (centerY - currentPan.y) / currentZoom;
    setZoom(1);
    setPan({
      x: Math.round(centerX - worldX),
      y: Math.round(centerY - worldY),
    });
  }, [viewportRef]);

  const panToWorldPoint = useCallback(
    (worldX: number, worldY: number) => {
      const rect = viewportRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0) return;
      const currentZoom = viewRef.current.zoom;
      setPan({
        x: Math.round(rect.width / 2 - worldX * currentZoom),
        y: Math.round(rect.height / 2 - worldY * currentZoom),
      });
    },
    [viewportRef],
  );

  return {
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
  };
}
