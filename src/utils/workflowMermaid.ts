import type { PipelineEdge, PipelineState } from '../types/pipeline';

export function mermaidSafeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_]/g, '_');
  return /^[a-zA-Z]/.test(cleaned) ? cleaned : `n_${cleaned}`;
}

export function escapeMermaidLabel(label: string): string {
  return label.replace(/"/g, "'").replace(/\n/g, ' ');
}

export function formatEdgeConditionLabel(edge: PipelineEdge): string | null {
  switch (edge.conditionType) {
    case 'on-pass':
      return 'On pass';
    case 'on-fail':
      return 'On fail';
    case 'retry': {
      const cap = edge.maxRetries && edge.maxRetries > 0 ? `max ${edge.maxRetries}x` : 'unbounded';
      return `Retry (${cap})`;
    }
    default:
      return null;
  }
}

export function formatEdgeSummary(
  edge: PipelineEdge,
  resolveText: (text: string) => string = (text) => text,
): string {
  const parts: string[] = [];
  const condLabel = formatEdgeConditionLabel(edge);
  if (condLabel) parts.push(condLabel);
  if (edge.requiresApproval) parts.push('Approval gate');
  const rawLabel = edge.label?.trim();
  if (rawLabel) parts.push(resolveText(rawLabel));
  return parts.join(' · ');
}

export function generateMermaidFlowchart(
  state: PipelineState,
  direction: 'LR' | 'TD' = 'LR',
  resolveText: (text: string) => string = (text) => text,
): string {
  const stationIds = new Set(state.stations.map((station) => station.id));
  const definitions = new Map(state.definitions.map((definition) => [definition.id, definition]));
  const lines = [`flowchart ${direction}`];

  for (const station of state.stations) {
    const nodeId = mermaidSafeId(station.id);
    const definition = definitions.get(station.definitionId);
    const labelParts = [resolveText(station.label)];
    if (station.optional) labelParts.push('optional');

    const inputs = (definition?.inputs || []).map((value) => resolveText(value).trim()).filter(Boolean);
    const outputs = (definition?.outputs || []).map((value) => resolveText(value).trim()).filter(Boolean);
    if (inputs.length > 0) labelParts.push(`In: ${inputs.join(', ')}`);
    if (outputs.length > 0) labelParts.push(`Out: ${outputs.join(', ')}`);

    lines.push(`  ${nodeId}["${escapeMermaidLabel(labelParts.join('<br/>'))}"]`);
  }

  for (const edge of state.edges) {
    if (!stationIds.has(edge.sourceId) || !stationIds.has(edge.targetId)) continue;
    const source = mermaidSafeId(edge.sourceId);
    const target = mermaidSafeId(edge.targetId);
    const arrow = edge.conditionType === 'retry' ? '-.->' : '-->';
    const summary = formatEdgeSummary(edge, resolveText);
    lines.push(summary
      ? `  ${source} ${arrow}|"${escapeMermaidLabel(summary)}"| ${target}`
      : `  ${source} ${arrow} ${target}`);
  }
  return lines.join('\n');
}
