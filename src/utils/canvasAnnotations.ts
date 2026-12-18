import type {
  CanvasAnnotations,
  CanvasPhaseFrame,
  CanvasStickyNote,
  CanvasStation,
} from '../types/pipeline';

export const MAX_CANVAS_PHASE_FRAMES = 100;
export const MAX_CANVAS_STICKY_NOTES = 100;
export const MAX_CANVAS_PHASE_FRAME_MEMBERS = 200;
export const MAX_CANVAS_PHASE_FRAME_LABEL_LENGTH = 200;
export const MAX_CANVAS_STICKY_NOTE_LENGTH = 1000;
const MAX_CANVAS_COORDINATE = 1_000_000;

function normalizeCoordinate(value: number): number {
  return Math.max(-MAX_CANVAS_COORDINATE, Math.min(MAX_CANVAS_COORDINATE, Math.round(value)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function createAnnotationId(prefix: string, existingIds: readonly string[] = []): string {
  const usedIds = new Set(existingIds);
  let id: string;
  do {
    id = `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  } while (usedIds.has(id));
  return id;
}

export function createCanvasPhaseFrame(
  selectedStationIds: readonly string[],
  stations: readonly CanvasStation[],
  existingFrames: readonly CanvasPhaseFrame[] = [],
): CanvasPhaseFrame | null {
  const validStationIds = new Set(stations.map((station) => station.id));
  const stationIds = [...new Set(selectedStationIds.filter((id) => validStationIds.has(id)))];
  if (stationIds.length === 0) return null;

  return {
    id: createAnnotationId('phase', existingFrames.map((frame) => frame.id)),
    label: 'New phase',
    stationIds,
  };
}

export function createCanvasStickyNote(x: number, y: number, existingNotes: readonly CanvasStickyNote[] = []): CanvasStickyNote {
  return {
    id: createAnnotationId('note', existingNotes.map((note) => note.id)),
    text: 'New note',
    x: Number.isFinite(x) ? normalizeCoordinate(x) : 0,
    y: Number.isFinite(y) ? normalizeCoordinate(y) : 0,
  };
}

export function normalizeCanvasAnnotations(
  value: unknown,
  stations: readonly CanvasStation[],
): CanvasAnnotations {
  if (!isRecord(value)) return { phaseFrames: [], stickyNotes: [] };
  const stationIds = new Set(stations.map((station) => station.id));
  const frameIds = new Set<string>();
  const phaseFrames: CanvasPhaseFrame[] = [];

  if (Array.isArray(value.phaseFrames)) {
    for (const candidate of value.phaseFrames) {
      if (!isRecord(candidate) || typeof candidate.id !== 'string' || !candidate.id.trim()) continue;
      const id = candidate.id.trim();
      if (frameIds.has(id) || !Array.isArray(candidate.stationIds)) continue;
      const members = [...new Set(
        candidate.stationIds.filter(
          (id): id is string => typeof id === 'string' && stationIds.has(id),
        ),
      )].slice(0, MAX_CANVAS_PHASE_FRAME_MEMBERS);
      if (members.length === 0) continue;

      const label = typeof candidate.label === 'string' ? candidate.label.trim() : '';
      phaseFrames.push({
        id,
        label: (label || 'New phase').slice(0, MAX_CANVAS_PHASE_FRAME_LABEL_LENGTH),
        stationIds: members,
      });
      frameIds.add(id);
      if (phaseFrames.length >= MAX_CANVAS_PHASE_FRAMES) break;
    }
  }

  const noteIds = new Set<string>();
  const stickyNotes: CanvasStickyNote[] = [];
  if (Array.isArray(value.stickyNotes)) {
    for (const candidate of value.stickyNotes) {
      if (
        !isRecord(candidate) ||
        typeof candidate.id !== 'string' ||
        !candidate.id.trim() ||
        typeof candidate.text !== 'string' ||
        typeof candidate.x !== 'number' ||
        !Number.isFinite(candidate.x) ||
        typeof candidate.y !== 'number' ||
        !Number.isFinite(candidate.y)
      ) {
        continue;
      }
      const id = candidate.id.trim();
      if (noteIds.has(id)) continue;
      const text = candidate.text.slice(0, MAX_CANVAS_STICKY_NOTE_LENGTH);
      if (!text.trim()) continue;
      stickyNotes.push({
        id,
        text,
        x: normalizeCoordinate(candidate.x),
        y: normalizeCoordinate(candidate.y),
      });
      noteIds.add(id);
      if (stickyNotes.length >= MAX_CANVAS_STICKY_NOTES) break;
    }
  }

  return { phaseFrames, stickyNotes };
}

export function pruneCanvasAnnotations(
  value: unknown,
  stations: readonly CanvasStation[],
): CanvasAnnotations {
  return normalizeCanvasAnnotations(value, stations);
}

export function addStationsToCanvasPhaseFrame(
  annotations: CanvasAnnotations,
  frameId: string,
  stationIds: readonly string[],
  stations: readonly CanvasStation[],
): CanvasAnnotations {
  const validStationIds = new Set(stations.map((station) => station.id));
  return {
    ...annotations,
    phaseFrames: annotations.phaseFrames.map((frame) =>
      frame.id === frameId
        ? {
            ...frame,
            stationIds: [...new Set([
              ...frame.stationIds,
              ...stationIds.filter((id) => validStationIds.has(id)),
            ])].slice(0, MAX_CANVAS_PHASE_FRAME_MEMBERS),
          }
        : frame,
    ),
  };
}

export function removeStationsFromCanvasPhaseFrame(
  annotations: CanvasAnnotations,
  frameId: string,
  stationIds: readonly string[],
): CanvasAnnotations {
  const removedIds = new Set(stationIds);
  return {
    ...annotations,
    phaseFrames: annotations.phaseFrames.flatMap((frame) => {
      if (frame.id !== frameId) return [frame];
      const remainingStationIds = frame.stationIds.filter((id) => !removedIds.has(id));
      return remainingStationIds.length > 0
        ? [{ ...frame, stationIds: remainingStationIds }]
        : [];
    }),
  };
}
