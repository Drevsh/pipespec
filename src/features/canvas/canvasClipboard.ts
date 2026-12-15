import type { CanvasStation, PipelineEdge } from '../../types/pipeline';

export interface CanvasClipboardPayload {
  stations: CanvasStation[];
  edges: PipelineEdge[];
  pasteCount: number;
}

export function buildClipboardPayload(
  selectedStationIds: string[],
  allStations: CanvasStation[],
  allEdges: PipelineEdge[],
): CanvasClipboardPayload | null {
  if (selectedStationIds.length === 0) return null;
  const chosen = new Set(selectedStationIds);
  const stations = allStations
    .filter((st) => chosen.has(st.id))
    .map((st) => ({
      ...st,
      agentIds: [...st.agentIds],
      skillIds: [...st.skillIds],
      binaryFileIds: st.binaryFileIds ? [...st.binaryFileIds] : undefined,
    }));
  if (stations.length === 0) return null;

  const edges = allEdges
    .filter((edge) => chosen.has(edge.sourceId) && chosen.has(edge.targetId))
    .map((edge) => ({ ...edge }));

  return {
    stations,
    edges,
    pasteCount: 0,
  };
}

function uniqueCopyLabel(base: string, existingLower: Set<string>): string {
  const cleanBase = base.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '').trim() || base;
  let candidate = `${cleanBase} (Copy)`;
  let n = 2;
  while (existingLower.has(candidate.toLowerCase())) {
    candidate = `${cleanBase} (Copy ${n})`;
    n += 1;
  }
  existingLower.add(candidate.toLowerCase());
  return candidate;
}

export function materializePastedSubgraph(
  payload: CanvasClipboardPayload,
  existingStations: CanvasStation[],
  makeId: (prefix: 'st' | 'edge') => string,
  offsetStep = 32,
): {
  stations: CanvasStation[];
  edges: PipelineEdge[];
  nextPasteCount: number;
} {
  const nextPasteCount = payload.pasteCount + 1;
  const delta = offsetStep * nextPasteCount;
  const existingLabels = new Set(
    existingStations.map((st) => st.label.trim().toLowerCase()),
  );
  const idMap = new Map<string, string>();

  const stations: CanvasStation[] = payload.stations.map((original) => {
    const newId = makeId('st');
    idMap.set(original.id, newId);
    return {
      ...original,
      id: newId,
      label: uniqueCopyLabel(original.label, existingLabels),
      x: original.x + delta,
      y: original.y + delta,
      agentIds: [...original.agentIds],
      skillIds: [...original.skillIds],
      binaryFileIds: original.binaryFileIds ? [...original.binaryFileIds] : undefined,
    };
  });

  const edges: PipelineEdge[] = payload.edges
    .map((edge) => {
      const nextSource = idMap.get(edge.sourceId);
      const nextTarget = idMap.get(edge.targetId);
      if (!nextSource || !nextTarget) return null;
      return {
        ...edge,
        id: makeId('edge'),
        sourceId: nextSource,
        targetId: nextTarget,
      };
    })
    .filter((edge): edge is PipelineEdge => edge !== null);

  return { stations, edges, nextPasteCount };
}
