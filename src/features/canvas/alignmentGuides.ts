export interface AlignmentBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface AlignmentGuide {
  orientation: 'vertical' | 'horizontal';
  position: number;
  start: number;
  end: number;
}

export interface AlignmentSnapResult {
  x: number;
  y: number;
  guides: AlignmentGuide[];
}

export const ALIGNMENT_SNAP_THRESHOLD = 6;

/**
 * Computes magnetic alignment snapping for a moving station card against stationary cards.
 * Checks left/center/right for vertical guides and top/center/bottom for horizontal guides.
 */
export function computeAlignmentSnap(
  moving: AlignmentBox,
  others: AlignmentBox[],
  threshold = ALIGNMENT_SNAP_THRESHOLD,
): AlignmentSnapResult {
  if (others.length === 0) {
    return { x: moving.x, y: moving.y, guides: [] };
  }

  const movingXAnchors = [
    { value: moving.x, offset: 0 },
    { value: moving.x + moving.width / 2, offset: moving.width / 2 },
    { value: moving.x + moving.width, offset: moving.width },
  ];

  const movingYAnchors = [
    { value: moving.y, offset: 0 },
    { value: moving.y + moving.height / 2, offset: moving.height / 2 },
    { value: moving.y + moving.height, offset: moving.height },
  ];

  let bestDx: number | null = null;
  let bestXDist = threshold + 0.001;
  let snappedVerticalPos: number | null = null;

  let bestDy: number | null = null;
  let bestYDist = threshold + 0.001;
  let snappedHorizontalPos: number | null = null;

  for (const other of others) {
    const otherXAnchors = [other.x, other.x + other.width / 2, other.x + other.width];
    for (const m of movingXAnchors) {
      for (const ox of otherXAnchors) {
        const dist = Math.abs(m.value - ox);
        if (dist < bestXDist) {
          bestXDist = dist;
          bestDx = ox - m.value;
          snappedVerticalPos = ox;
        }
      }
    }

    const otherYAnchors = [other.y, other.y + other.height / 2, other.y + other.height];
    for (const m of movingYAnchors) {
      for (const oy of otherYAnchors) {
        const dist = Math.abs(m.value - oy);
        if (dist < bestYDist) {
          bestYDist = dist;
          bestDy = oy - m.value;
          snappedHorizontalPos = oy;
        }
      }
    }
  }

  const nextX = bestDx !== null ? Math.round(moving.x + bestDx) : moving.x;
  const nextY = bestDy !== null ? Math.round(moving.y + bestDy) : moving.y;
  const guides: AlignmentGuide[] = [];

  if (snappedVerticalPos !== null) {
    const matched = others.filter(
      (o) =>
        Math.abs(o.x - snappedVerticalPos!) < 0.5 ||
        Math.abs(o.x + o.width / 2 - snappedVerticalPos!) < 0.5 ||
        Math.abs(o.x + o.width - snappedVerticalPos!) < 0.5,
    );
    const minY = Math.min(nextY, ...matched.map((o) => o.y)) - 18;
    const maxY = Math.max(nextY + moving.height, ...matched.map((o) => o.y + o.height)) + 18;
    guides.push({
      orientation: 'vertical',
      position: Math.round(snappedVerticalPos),
      start: Math.round(minY),
      end: Math.round(maxY),
    });
  }

  if (snappedHorizontalPos !== null) {
    const matched = others.filter(
      (o) =>
        Math.abs(o.y - snappedHorizontalPos!) < 0.5 ||
        Math.abs(o.y + o.height / 2 - snappedHorizontalPos!) < 0.5 ||
        Math.abs(o.y + o.height - snappedHorizontalPos!) < 0.5,
    );
    const minX = Math.min(nextX, ...matched.map((o) => o.x)) - 18;
    const maxX = Math.max(nextX + moving.width, ...matched.map((o) => o.x + o.width)) + 18;
    guides.push({
      orientation: 'horizontal',
      position: Math.round(snappedHorizontalPos),
      start: Math.round(minX),
      end: Math.round(maxX),
    });
  }

  return { x: nextX, y: nextY, guides };
}
