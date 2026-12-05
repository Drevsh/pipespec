import type { MarkdownDefinition, PipelineState } from '../types/pipeline';

export interface StationArtifactContract {
  stationId: string;
  stationLabel: string;
  isEntryStation: boolean;
  declaredInputs: string[];
  declaredOutputs: string[];
  satisfiedInputs: string[];
  missingInputs: string[];
  availableUpstreamOutputs: string[];
}

export function normalizeArtifactName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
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
  const stationIds = new Set(state.stations.map((s) => s.id));

  // Build reverse adjacency for forward (non-retry) edges
  const incomingByStation = new Map<string, { sourceId: string; label?: string }[]>();
  for (const s of state.stations) {
    incomingByStation.set(s.id, []);
  }

  for (const edge of state.edges) {
    if (!stationIds.has(edge.sourceId) || !stationIds.has(edge.targetId)) continue;
    if (edge.sourceId === edge.targetId) continue;
    if (edge.conditionType === 'retry') continue;
    incomingByStation.get(edge.targetId)!.push({
      sourceId: edge.sourceId,
      label: edge.label,
    });
  }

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

  for (const station of state.stations) {
    const directIncoming = incomingByStation.get(station.id) || [];
    const isEntryStation = directIncoming.length === 0;
    const declaredInputs = inputsByStation.get(station.id) || [];
    const declaredOutputs = outputsByStation.get(station.id) || [];

    // Collect all transitive upstream stations & edge labels via BFS
    const visitedUpstream = new Set<string>();
    const queue: string[] = [];
    const incomingLabels: string[] = [];

    for (const inc of directIncoming) {
      if (inc.label?.trim()) {
        incomingLabels.push(normalizeArtifactName(inc.label));
      }
      if (!visitedUpstream.has(inc.sourceId)) {
        visitedUpstream.add(inc.sourceId);
        queue.push(inc.sourceId);
      }
    }

    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const inc of incomingByStation.get(curr) || []) {
        if (!visitedUpstream.has(inc.sourceId)) {
          visitedUpstream.add(inc.sourceId);
          queue.push(inc.sourceId);
        }
      }
    }

    const availableOutputs: string[] = [];
    const normalizedAvailable = new Set<string>();

    for (const upId of visitedUpstream) {
      for (const out of outputsByStation.get(upId) || []) {
        const norm = normalizeArtifactName(out);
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
      satisfiedInputs,
      missingInputs,
      availableUpstreamOutputs: availableOutputs,
    };
  }

  return result;
}
