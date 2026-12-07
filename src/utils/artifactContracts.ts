import type { CanvasStation, MarkdownDefinition, PipelineEdge, PipelineState } from '../types/pipeline';

export interface StationArtifactContract {
  stationId: string;
  stationLabel: string;
  isEntryStation: boolean;
  declaredInputs: string[];
  declaredOutputs: string[];
  usedOutputs: string[];
  satisfiedInputs: string[];
  missingInputs: string[];
  availableUpstreamOutputs: string[];
}

export function normalizeArtifactName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function buildIncomingEdges(
  stations: CanvasStation[],
  edges: PipelineEdge[],
): Map<string, { sourceId: string; label?: string }[]> {
  const stationIds = new Set(stations.map((station) => station.id));
  const incoming = new Map(stations.map((station) => [station.id, [] as { sourceId: string; label?: string }[]]));
  for (const edge of edges) {
    if (!stationIds.has(edge.sourceId) || !stationIds.has(edge.targetId)) continue;
    if (edge.sourceId === edge.targetId || edge.conditionType === 'retry') continue;
    incoming.get(edge.targetId)!.push({ sourceId: edge.sourceId, label: edge.label });
  }
  return incoming;
}

function collectUpstreamStations(
  stationId: string,
  incoming: Map<string, { sourceId: string; label?: string }[]>,
): Set<string> {
  const visited = new Set<string>();
  const queue = [stationId];
  for (let index = 0; index < queue.length; index += 1) {
    for (const edge of incoming.get(queue[index]) || []) {
      if (!visited.has(edge.sourceId)) {
        visited.add(edge.sourceId);
        queue.push(edge.sourceId);
      }
    }
  }
  return visited;
}

export interface ArtifactDependency {
  sourceId: string;
  targetId: string;
  artifacts: string[];
}

export function findArtifactMatches(
  stations: CanvasStation[],
  edges: PipelineEdge[],
  definitions: MarkdownDefinition[],
): ArtifactDependency[] {
  const defs = new Map(definitions.map((definition) => [definition.id, definition]));
  const stationById = new Map(stations.map((station) => [station.id, station]));
  const incoming = buildIncomingEdges(stations, edges);
  const matches: ArtifactDependency[] = [];
  for (const target of stations) {
    const inputs = new Set((defs.get(target.definitionId)?.inputs || []).map(normalizeArtifactName).filter(Boolean));
    if (!inputs.size) continue;
    for (const sourceId of collectUpstreamStations(target.id, incoming)) {
      if (sourceId === target.id) continue;
      const source = stationById.get(sourceId);
      if (!source) continue;
      const artifacts = new Map<string, string>();
      for (const output of defs.get(source.definitionId)?.outputs || []) {
        const key = normalizeArtifactName(output);
        if (key && inputs.has(key) && !artifacts.has(key)) artifacts.set(key, output.trim());
      }
      if (artifacts.size) matches.push({ sourceId, targetId: target.id, artifacts: [...artifacts.values()] });
    }
  }
  return matches;
}

export function findArtifactDependencies(
  stations: CanvasStation[],
  edges: PipelineEdge[],
  definitions: MarkdownDefinition[],
): ArtifactDependency[] {
  const incoming = buildIncomingEdges(stations, edges);
  const upstreamById = new Map(stations.map((station) => [
    station.id,
    collectUpstreamStations(station.id, incoming),
  ]));
  const directConnections = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (!directConnections.has(edge.sourceId)) directConnections.set(edge.sourceId, new Set());
    if (!directConnections.has(edge.targetId)) directConnections.set(edge.targetId, new Set());
    directConnections.get(edge.sourceId)!.add(edge.targetId);
    directConnections.get(edge.targetId)!.add(edge.sourceId);
  }

  return findArtifactMatches(stations, edges, definitions).filter(
    ({ sourceId, targetId }) =>
      !directConnections.get(sourceId)?.has(targetId) && !upstreamById.get(sourceId)?.has(targetId),
  );
}

/**
 * Analyzes declared input/output artifact contracts across all stations.
 * Retry back-edges are excluded from upstream lineage traversal so bounded
 * QA -> Implementation retry loops do not pollute upstream artifact discovery.
 */
export function analyzeArtifactContracts(
  state: PipelineState,
): Record<string, StationArtifactContract> {
  const defMap = new Map<string, MarkdownDefinition>(
    state.definitions.map((d) => [d.id, d]),
  );
  const incomingByStation = buildIncomingEdges(state.stations, state.edges);

  // Precompute outputs per station
  const outputsByStation = new Map<string, string[]>();
  const inputsByStation = new Map<string, string[]>();
  for (const station of state.stations) {
    const def = defMap.get(station.definitionId);
    outputsByStation.set(
      station.id,
      (def?.outputs || []).map((o) => o.trim()).filter(Boolean),
    );
    inputsByStation.set(
      station.id,
      (def?.inputs || []).map((i) => i.trim()).filter(Boolean),
    );
  }

  const result: Record<string, StationArtifactContract> = {};
  const usedOutputsByStation = new Map(state.stations.map((station) => [station.id, new Set<string>()]));

  for (const station of state.stations) {
    const directIncoming = incomingByStation.get(station.id) || [];
    const isEntryStation = directIncoming.length === 0;
    const declaredInputs = inputsByStation.get(station.id) || [];
    const declaredOutputs = outputsByStation.get(station.id) || [];
    const normalizedInputs = new Set(declaredInputs.map(normalizeArtifactName));

    // Collect all transitive upstream stations & edge labels via BFS
    const visitedUpstream = collectUpstreamStations(station.id, incomingByStation);
    const incomingLabels: string[] = [];

    for (const inc of directIncoming) {
      if (inc.label?.trim()) {
        incomingLabels.push(normalizeArtifactName(inc.label));
      }
    }

    const availableOutputs: string[] = [];
    const normalizedAvailable = new Set<string>();

    for (const upId of visitedUpstream) {
      for (const out of outputsByStation.get(upId) || []) {
        const norm = normalizeArtifactName(out);
        if (upId !== station.id && normalizedInputs.has(norm)) {
          usedOutputsByStation.get(upId)?.add(norm);
        }
        if (!normalizedAvailable.has(norm)) {
          normalizedAvailable.add(norm);
          availableOutputs.push(out);
        }
      }
    }

    const satisfiedInputs: string[] = [];
    const missingInputs: string[] = [];

    for (const input of declaredInputs) {
      const normInput = normalizeArtifactName(input);
      if (isEntryStation) {
        // Entry stations consume external user/repo inputs
        satisfiedInputs.push(input);
        continue;
      }

      const matchedByOutput = normalizedAvailable.has(normInput);
      const matchedByEdgeLabel = incomingLabels.some(
        (lbl) => lbl === normInput || lbl.includes(normInput),
      );

      if (matchedByOutput || matchedByEdgeLabel) {
        satisfiedInputs.push(input);
      } else {
        missingInputs.push(input);
      }
    }

    result[station.id] = {
      stationId: station.id,
      stationLabel: station.label,
      isEntryStation,
      declaredInputs,
      declaredOutputs,
      usedOutputs: [],
      satisfiedInputs,
      missingInputs,
      availableUpstreamOutputs: availableOutputs,
    };
  }

  for (const station of state.stations) {
    const used = usedOutputsByStation.get(station.id);
    result[station.id].usedOutputs = result[station.id].declaredOutputs.filter(
      (output) => used?.has(normalizeArtifactName(output)),
    );
  }

  return result;
}
