import { useCallback, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { X } from 'lucide-react';
import type { CanvasStation, PipelineEdge } from '../../types/pipeline';
import { DEFAULT_STATION_HEIGHT, getStationWidth } from './canvasGeometry';

interface CanvasMinimapProps {
  stations: CanvasStation[];
  edges: PipelineEdge[];
  selectedStationIds: Set<string>;
  pan: { x: number; y: number };
  zoom: number;
  viewportSize: { width: number; height: number };
  stationHeights: Record<string, number>;
  onPanToWorldPoint: (worldX: number, worldY: number) => void;
  onClose: () => void;
}

const MAP_WIDTH = 188;
const MAP_HEIGHT = 118;
const PAD = 64;

export function CanvasMinimap({
  stations,
  edges,
  selectedStationIds,
  pan,
  zoom,
  viewportSize,
  stationHeights,
  onPanToWorldPoint,
  onClose,
}: CanvasMinimapProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const draggingRef = useRef(false);

  const viewWorldLeft = -pan.x / zoom;
  const viewWorldTop = -pan.y / zoom;
  const viewWorldWidth = Math.max(viewportSize.width, 320) / zoom;
  const viewWorldHeight = Math.max(viewportSize.height, 240) / zoom;

  const stationMap = new Map(stations.map((s) => [s.id, s]));

  const minX = Math.min(
    viewWorldLeft,
    ...(stations.length > 0 ? stations.map((s) => s.x) : [0]),
  ) - PAD;
  const minY = Math.min(
    viewWorldTop,
    ...(stations.length > 0 ? stations.map((s) => s.y) : [0]),
  ) - PAD;
  const maxX = Math.max(
    viewWorldLeft + viewWorldWidth,
    ...(stations.length > 0 ? stations.map((s) => s.x + getStationWidth(s)) : [800]),
  ) + PAD;
  const maxY = Math.max(
    viewWorldTop + viewWorldHeight,
    ...(stations.length > 0
      ? stations.map((s) => s.y + (stationHeights[s.id] || DEFAULT_STATION_HEIGHT))
      : [500]),
  ) + PAD;

  const worldW = Math.max(maxX - minX, 320);
  const worldH = Math.max(maxY - minY, 200);
  const scale = Math.min(MAP_WIDTH / worldW, MAP_HEIGHT / worldH);
  const offsetX = (MAP_WIDTH - worldW * scale) / 2;
  const offsetY = (MAP_HEIGHT - worldH * scale) / 2;

  const toMapX = (wx: number) => offsetX + (wx - minX) * scale;
  const toMapY = (wy: number) => offsetY + (wy - minY) * scale;

  const panFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const mx = clientX - rect.left;
      const my = clientY - rect.top;
      const worldX = minX + (mx - offsetX) / scale;
      const worldY = minY + (my - offsetY) / scale;
      onPanToWorldPoint(worldX, worldY);
    },
    [minX, minY, offsetX, offsetY, scale, onPanToWorldPoint],
  );

  const handlePointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    e.stopPropagation();
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    panFromPointer(e.clientX, e.clientY);
  };

  const handlePointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    panFromPointer(e.clientX, e.clientY);
  };

  const handlePointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if capture already released
    }
  };

  return (
    <div
      data-canvas-overlay="true"
      data-testid="canvas-minimap"
      className="hidden sm:flex flex-col absolute bottom-16 right-4 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg overflow-hidden pointer-events-auto"
    >
      <div className="px-2 py-1 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Minimap
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Hide minimap"
          className="w-4 h-4 inline-flex items-center justify-center rounded text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
        >
          <X className="w-3 h-3" aria-hidden="true" />
        </button>
      </div>

      <svg
        ref={svgRef}
        width={MAP_WIDTH}
        height={MAP_HEIGHT}
        role="application"
        aria-label="Canvas minimap — click or drag to pan"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className="block cursor-crosshair bg-slate-50/70 dark:bg-slate-950/70 select-none"
      >
        {/* Edges */}
        {edges.map((edge) => {
          const src = stationMap.get(edge.sourceId);
          const tgt = stationMap.get(edge.targetId);
          if (!src || !tgt) return null;
          const x1 = toMapX(src.x + getStationWidth(src));
          const y1 = toMapY(src.y + (stationHeights[src.id] || DEFAULT_STATION_HEIGHT) * 0.35);
          const x2 = toMapX(tgt.x);
          const y2 = toMapY(tgt.y + (stationHeights[tgt.id] || DEFAULT_STATION_HEIGHT) * 0.35);
          return (
            <line
              key={edge.id}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              strokeWidth={1.1}
              className="text-slate-400 dark:text-slate-600"
            />
          );
        })}

        {/* Stations */}
        {stations.map((station) => {
          const w = Math.max(6, getStationWidth(station) * scale);
          const h = Math.max(4, (stationHeights[station.id] || DEFAULT_STATION_HEIGHT) * scale);
          const selected = selectedStationIds.has(station.id);
          return (
            <rect
              key={station.id}
              x={toMapX(station.x)}
              y={toMapY(station.y)}
              width={w}
              height={h}
              rx={2}
              className={
                selected
                  ? 'fill-blue-600 dark:fill-blue-500 stroke-blue-700 dark:stroke-blue-300'
                  : 'fill-slate-300 dark:fill-slate-700 stroke-slate-400 dark:stroke-slate-600'
              }
              strokeWidth={selected ? 1.2 : 0.75}
            />
          );
        })}

        {/* Current viewport frame */}
        <rect
          x={toMapX(viewWorldLeft)}
          y={toMapY(viewWorldTop)}
          width={Math.max(12, viewWorldWidth * scale)}
          height={Math.max(10, viewWorldHeight * scale)}
          rx={2}
          className="fill-blue-500/10 stroke-blue-600 dark:stroke-blue-400"
          strokeWidth={1.25}
        />
      </svg>
    </div>
  );
}
