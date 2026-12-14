import type { CanvasStation } from '../../types/pipeline.ts';

export const STATION_CARD_WIDTH = 236;
export const MAX_STATION_CARD_WIDTH = 720;
export const PORT_OFFSET_Y = 56;

export interface StationPosition {
  id: string;
  x: number;
  y: number;
}

interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function selectionBounds(x1: number, y1: number, x2: number, y2: number): Bounds {
  return {
    left: Math.min(x1, x2),
    top: Math.min(y1, y2),
    right: Math.max(x1, x2),
    bottom: Math.max(y1, y2),
  };
}

export function boundsIntersect(a: Bounds, b: Bounds): boolean {
  return a.right >= b.left && a.left <= b.right && a.bottom >= b.top && a.top <= b.bottom;
}

export function translateStationPositions(
  positions: StationPosition[],
  dx: number,
  dy: number,
): StationPosition[] {
  return positions.map(({ id, x, y }) => ({ id, x: x + dx, y: y + dy }));
}

export function clampStationWidth(width: number): number {
  return Math.round(Math.min(MAX_STATION_CARD_WIDTH, Math.max(STATION_CARD_WIDTH, width)));
}

export function getStationWidth(station: CanvasStation): number {
  return typeof station.width === 'number' && Number.isFinite(station.width)
    ? clampStationWidth(station.width)
    : STATION_CARD_WIDTH;
}

export function getInitialStationWidth(label: string): number {
  const text = document.createElement('span');
  text.className = 'font-display text-sm font-semibold whitespace-pre';
  text.textContent = label;
  text.style.position = 'fixed';
  text.style.visibility = 'hidden';
  document.body.appendChild(text);
  const textWidth = text.getBoundingClientRect().width;
  text.remove();
  return clampStationWidth(Math.ceil(textWidth + 144));
}

export function zoomAtPoint(
  zoom: number,
  pan: { x: number; y: number },
  point: { x: number; y: number },
  delta: number,
): { zoom: number; pan: { x: number; y: number } } {
  const nextZoom = Math.min(1.5, Math.max(0.35, zoom * Math.exp(-delta * 0.001)));
  const ratio = nextZoom / zoom;
  return {
    zoom: nextZoom,
    pan: {
      x: point.x - (point.x - pan.x) * ratio,
      y: point.y - (point.y - pan.y) * ratio,
    },
  };
}

export interface WireDragState {
  sourceId: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export function buildEdgeGeometry(x1: number, y1: number, x2: number, y2: number): {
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
