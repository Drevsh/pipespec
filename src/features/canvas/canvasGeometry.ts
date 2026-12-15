import type { CanvasStation } from '../../types/pipeline';

export const STATION_CARD_WIDTH = 236;
export const STATION_WIDTH = STATION_CARD_WIDTH;
export const MAX_STATION_CARD_WIDTH = 720;
export const STATION_MIN_WIDTH = STATION_CARD_WIDTH;
export const STATION_MAX_WIDTH = MAX_STATION_CARD_WIDTH;
export const PORT_OFFSET_Y = 56;
export const DEFAULT_STATION_HEIGHT = 216;
export const CANVAS_MIN_ZOOM = 0.35;
export const CANVAS_MAX_ZOOM = 1.5;

export interface WireDragState {
  sourceId: string;
  startX: number;
  startY: number;
  currentX: number;
  currentY: number;
}

export interface StationPosition {
  id: string;
  x: number;
  y: number;
}

export interface CanvasBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface EdgeObstacleBox extends CanvasBounds {
  id: string;
}

export interface EdgeGeometryOptions {
  sourceBox?: EdgeObstacleBox;
  targetBox?: EdgeObstacleBox;
  obstacles?: EdgeObstacleBox[];
}

export function clampStationWidth(width: number): number {
  return Math.round(Math.min(MAX_STATION_CARD_WIDTH, Math.max(STATION_CARD_WIDTH, width)));
}

export function getStationWidth(station: Pick<CanvasStation, 'width'>): number {
  return typeof station.width === 'number' && Number.isFinite(station.width)
    ? clampStationWidth(station.width)
    : STATION_CARD_WIDTH;
}

export function getInitialStationWidth(label: string): number {
  return clampStationWidth(Math.max(STATION_CARD_WIDTH, label.trim().length * 8.2 + 96));
}

export function translateStationPositions(
  positions: StationPosition[],
  dx: number,
  dy: number,
): StationPosition[] {
  return positions.map((pos) => ({
    id: pos.id,
    x: pos.x + dx,
    y: pos.y + dy,
  }));
}

export function selectionBounds(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
): CanvasBounds {
  return {
    left: Math.min(startX, endX),
    top: Math.min(startY, endY),
    right: Math.max(startX, endX),
    bottom: Math.max(startY, endY),
  };
}

export function boundsIntersect(a: CanvasBounds, b: CanvasBounds): boolean {
  return a.left <= b.right && a.right >= b.left && a.top <= b.bottom && a.bottom >= b.top;
}

export function zoomAtPoint(
  zoom: number,
  pan: { x: number; y: number },
  point: { x: number; y: number },
  deltaY: number,
): { zoom: number; pan: { x: number; y: number } } {
  const factor = Math.exp(-deltaY * 0.0018);
  const nextZoom = Number(
    Math.min(CANVAS_MAX_ZOOM, Math.max(CANVAS_MIN_ZOOM, zoom * factor)).toFixed(3),
  );
  if (nextZoom === zoom) return { zoom, pan };
  const worldX = (point.x - pan.x) / zoom;
  const worldY = (point.y - pan.y) / zoom;
  return {
    zoom: nextZoom,
    pan: {
      x: point.x - worldX * nextZoom,
      y: point.y - worldY * nextZoom,
    },
  };
}

export function buildRoundedPolylinePath(
  points: { x: number; y: number }[],
  cornerRadius = 16,
): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  const parts: string[] = [`M ${points[0].x} ${points[0].y}`];
  for (let i = 1; i < points.length - 1; i += 1) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];
    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    if (len1 < 0.01 || len2 < 0.01) {
      parts.push(`L ${curr.x} ${curr.y}`);
      continue;
    }
    const r = Math.min(cornerRadius, len1 / 2, len2 / 2);
    const p1x = curr.x - (dx1 / len1) * r;
    const p1y = curr.y - (dy1 / len1) * r;
    const p2x = curr.x + (dx2 / len2) * r;
    const p2y = curr.y + (dy2 / len2) * r;
    parts.push(`L ${p1x} ${p1y}`, `Q ${curr.x} ${curr.y} ${p2x} ${p2y}`);
  }
  const last = points[points.length - 1];
  parts.push(`L ${last.x} ${last.y}`);
  return parts.join(' ');
}

function pointInsideAnyBox(
  x: number,
  y: number,
  boxes: EdgeObstacleBox[],
  padX = 48,
  padY = 14,
): boolean {
  return boxes.some(
    (box) =>
      x >= box.left - padX &&
      x <= box.right + padX &&
      y >= box.top - padY &&
      y <= box.bottom + padY,
  );
}

export function buildEdgeGeometry(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  options?: EdgeGeometryOptions,
): { path: string; labelX: number; labelY: number } {
  const obstacles = options?.obstacles || [];
  const sourceTop = options?.sourceBox ? options.sourceBox.top : y1 - PORT_OFFSET_Y;
  const sourceBottom = options?.sourceBox
    ? options.sourceBox.bottom
    : sourceTop + DEFAULT_STATION_HEIGHT;
  const targetTop = options?.targetBox ? options.targetBox.top : y2 - PORT_OFFSET_Y;
  const targetBottom = options?.targetBox
    ? options.targetBox.bottom
    : targetTop + DEFAULT_STATION_HEIGHT;

  if (x2 < x1 + 24) {
    // Tiered / multi-row wrap-around edge (routes cleanly through the inter-row gutter)
    if (Math.abs(y2 - y1) >= 120) {
      const loopOut = 32;
      const rightX = x1 + loopOut;
      const leftX = x2 - loopOut;
      const corridorMinX = Math.min(leftX, rightX) - 16;
      const corridorMaxX = Math.max(leftX, rightX) + 16;

      let channelY: number;
      if (y2 > y1) {
        // Going downward to a lower row: stay below every card on the upper row
        let upperRowBottom = sourceBottom;
        for (const obs of obstacles) {
          if (obs.right >= corridorMinX && obs.left <= corridorMaxX && obs.top < targetTop - 12) {
            upperRowBottom = Math.max(upperRowBottom, obs.bottom);
          }
        }
        if (targetTop - upperRowBottom >= 28) {
          channelY = Math.round((upperRowBottom + targetTop) / 2);
        } else {
          // Cards are very close vertically; route right below the upper row or below both if overlapping
          const midCandidate = Math.round((upperRowBottom + targetTop) / 2);
          channelY =
            upperRowBottom <= targetTop + 8
              ? Math.max(upperRowBottom + 12, midCandidate)
              : Math.max(upperRowBottom, targetBottom) + 30;
        }
      } else {
        // Going upward to an earlier row (e.g., retry loop): stay in the gutter between upper & lower rows
        let upperRowBottom = targetBottom;
        for (const obs of obstacles) {
          if (obs.right >= corridorMinX && obs.left <= corridorMaxX && obs.top < sourceTop - 12) {
            upperRowBottom = Math.max(upperRowBottom, obs.bottom);
          }
        }
        if (sourceTop - upperRowBottom >= 28) {
          channelY = Math.round((upperRowBottom + sourceTop) / 2);
        } else {
          channelY = Math.min(sourceTop, targetTop) - 34;
        }
      }

      const path = buildRoundedPolylinePath(
        [
          { x: x1, y: y1 },
          { x: rightX, y: y1 },
          { x: rightX, y: channelY },
          { x: leftX, y: channelY },
          { x: leftX, y: y2 },
          { x: x2, y: y2 },
        ],
        16,
      );

      // Place label on the clear horizontal gutter segment, nudging horizontally if needed
      let labelX = Math.round((leftX + rightX) / 2);
      const labelY = channelY;
      if (obstacles.length > 0 && pointInsideAnyBox(labelX, labelY, obstacles, 42, 12)) {
        const candidates = [
          Math.round(leftX + (rightX - leftX) * 0.3),
          Math.round(leftX + (rightX - leftX) * 0.7),
        ];
        const clear = candidates.find((cx) => !pointInsideAnyBox(cx, labelY, obstacles, 42, 12));
        if (clear !== undefined) {
          labelX = clear;
        }
      }

      return { path, labelX, labelY };
    }

    // Same-row back-edge / retry loop: arch cleanly above cards in the corridor
    const corridorMinX = Math.min(x1, x2) - 48;
    const corridorMaxX = Math.max(x1, x2) + 48;
    let highestTop = Math.min(sourceTop, targetTop);
    for (const obs of obstacles) {
      if (obs.right >= corridorMinX && obs.left <= corridorMaxX && obs.bottom >= Math.min(y1, y2) - 80) {
        highestTop = Math.min(highestTop, obs.top);
      }
    }
    const loopTopY = Math.round(highestTop - 36);
    const rightX = x1 + 32;
    const leftX = x2 - 32;
    const path = buildRoundedPolylinePath(
      [
        { x: x1, y: y1 },
        { x: rightX, y: y1 },
        { x: rightX, y: loopTopY },
        { x: leftX, y: loopTopY },
        { x: leftX, y: y2 },
        { x: x2, y: y2 },
      ],
      16,
    );
    return {
      path,
      labelX: Math.round((leftX + rightX) / 2),
      labelY: loopTopY,
    };
  }

  // Standard forward connection
  const dx = Math.abs(x2 - x1);
  const offset = Math.max(54, Math.min(160, dx * 0.45));
  let labelX = (x1 + x2) / 2;
  let labelY = (y1 + y2) / 2 - 12;

  if (obstacles.length > 0) {
    const intermediateObstacles = obstacles.filter(
      (obs) => obs.id !== options?.sourceBox?.id && obs.id !== options?.targetBox?.id,
    );
    if (
      intermediateObstacles.length > 0 &&
      pointInsideAnyBox(labelX, labelY, intermediateObstacles, 38, 12)
    ) {
      const blocking = intermediateObstacles.find(
        (obs) =>
          labelX >= obs.left - 38 &&
          labelX <= obs.right + 38 &&
          labelY >= obs.top - 12 &&
          labelY <= obs.bottom + 12,
      );
      if (blocking) {
        labelY = Math.round(blocking.top - 20);
      }
    }
  }

  return {
    path: `M ${x1} ${y1} C ${x1 + offset} ${y1}, ${x2 - offset} ${y2}, ${x2} ${y2}`,
    labelX,
    labelY,
  };
}

export function buildArtifactDependencyGeometry(
  source: Pick<CanvasStation, 'x' | 'y' | 'width'>,
  target: Pick<CanvasStation, 'x' | 'y' | 'width'>,
): { path: string; labelX: number; labelY: number } {
  const x1 = source.x + getStationWidth(source) / 2;
  const y1 = source.y;
  const x2 = target.x + getStationWidth(target) / 2;
  const y2 = target.y;
  const controlY = Math.min(y1, y2) - 72;
  return {
    path: `M ${x1} ${y1} C ${x1} ${controlY}, ${x2} ${controlY}, ${x2} ${y2}`,
    labelX: (x1 + x2) / 2,
    labelY: (y1 + y2 + 6 * controlY) / 8 - 8,
  };
}
