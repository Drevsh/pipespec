import type { PipelineState } from '../types/pipeline';
import { pruneCanvasAnnotations } from './canvasAnnotations';

export type BulkStationAction =
  | { kind: 'delete' }
  | { kind: 'duplicate' }
  | { kind: 'align-x' | 'align-y' | 'distribute-x' | 'distribute-y' }
  | { kind: 'assign'; definitionId: string; definitionKind: 'agent' | 'skill' };

export function applyBulkStationAction(
  state: PipelineState,
  stationIds: string[],
  action: BulkStationAction,
  createId: (prefix: 'st' | 'edge') => string,
): PipelineState {
  const selectedIds = new Set(stationIds);
  const selected = state.stations.filter((station) => selectedIds.has(station.id));
  if (selected.length < 2) return state;

  if (action.kind === 'delete') {
    const stations = state.stations.filter((station) => !selectedIds.has(station.id));
    return {
      ...state,
      stations,
      edges: state.edges.filter((edge) => !selectedIds.has(edge.sourceId) && !selectedIds.has(edge.targetId)),
      canvasAnnotations: pruneCanvasAnnotations(state.canvasAnnotations, stations),
    };
  }
  if (action.kind === 'duplicate') {
    const labels = new Set(state.stations.map((station) => station.label.trim().toLowerCase()));
    const ids = new Map<string, string>();
    const copies = selected.map((station) => {
      const base = station.label.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
      let label = `${base} (Copy)`;
      let index = 2;
      while (labels.has(label.toLowerCase())) label = `${base} (Copy ${index++})`;
      labels.add(label.toLowerCase());
      const id = createId('st');
      ids.set(station.id, id);
      return { ...station, id, label, x: station.x + 32, y: station.y + 32, agentIds: [...station.agentIds], skillIds: [...station.skillIds] };
    });
    const copiedEdges = state.edges
      .filter((edge) => ids.has(edge.sourceId) && ids.has(edge.targetId))
      .map((edge) => ({ ...edge, id: createId('edge'), sourceId: ids.get(edge.sourceId)!, targetId: ids.get(edge.targetId)! }));
    return { ...state, stations: [...state.stations, ...copies], edges: [...state.edges, ...copiedEdges] };
  }
  if (action.kind === 'assign') {
    let changed = false;
    const stations = state.stations.map((station) => {
      if (!selectedIds.has(station.id)) return station;
      const field = action.definitionKind === 'agent' ? 'agentIds' : 'skillIds';
      if (station[field].includes(action.definitionId)) return station;
      changed = true;
      return { ...station, [field]: [...station[field], action.definitionId] };
    });
    return changed ? { ...state, stations } : state;
  }
  const axis = action.kind.endsWith('-x') ? 'x' : 'y';
  const sorted = [...selected].sort((a, b) => a[axis] - b[axis]);
  if (action.kind.startsWith('distribute') && sorted.length < 3) return state;
  const first = sorted[0][axis];
  const last = sorted[sorted.length - 1][axis];
  const positions = new Map(sorted.map((station, index) => [
    station.id,
    action.kind.startsWith('align') ? first : Math.round(first + (last - first) * index / (sorted.length - 1)),
  ]));
  let changed = false;
  const stations = state.stations.map((station) => {
    const position = positions.get(station.id);
    if (position === undefined || position === station[axis]) return station;
    changed = true;
    return { ...station, [axis]: position };
  });
  return changed ? { ...state, stations } : state;
}
