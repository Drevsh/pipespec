import type { MarkdownDefinition, PipelineState, WorkflowHarness } from '../types/pipeline';
import {
  checkDefinitionHarnessConformance,
  getWorkflowHarnessLabel,
  validateDefinitionFrontmatter,
} from './frontmatterValidator';
import { collectReferencedDefinitions, computeTopologicalStages } from './workflowGenerator';

export type LintSeverity = 'error' | 'warning' | 'info';

export type LintRuleCode =
  | 'cycle'
  | 'missing-definition'
  | 'frontmatter-error'
  | 'harness-mismatch'
  | 'isolated-station'
  | 'unassigned-agent'
  | 'unassigned-skill'
  | 'empty-edge-label'
  | 'duplicate-station-title'
  | 'empty-pipeline';

export type LintTarget =
  | { kind: 'station'; stationId: string }
  | { kind: 'edge'; edgeId: string }
  | { kind: 'definition'; definitionId: string }
  | { kind: 'workflow' };

export interface LintDiagnostic {
  id: string;
  severity: LintSeverity;
  code: LintRuleCode;
  title: string;
  detail: string;
  subjectName: string;
  target: LintTarget;
}

export interface PipelineLintReport {
  diagnostics: LintDiagnostic[];
  errorCount: number;
  warningCount: number;
  infoCount: number;
  stationSeverity: Record<string, LintSeverity>;
  edgeSeverity: Record<string, LintSeverity>;
}

const SEVERITY_RANK: Record<LintSeverity, number> = {
  error: 3,
  warning: 2,
  info: 1,
};

function escalateSeverity(
  map: Record<string, LintSeverity>,
  id: string,
  severity: LintSeverity,
): void {
  const existing = map[id];
  if (existing && SEVERITY_RANK[existing] >= SEVERITY_RANK[severity]) return;
  map[id] = severity;
}

export function lintPipeline(state: PipelineState): PipelineLintReport {
  const diagnostics: LintDiagnostic[] = [];
  const stationSeverity: Record<string, LintSeverity> = {};
  const edgeSeverity: Record<string, LintSeverity> = {};

  const targetHarness: WorkflowHarness =
    state.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';
  const harnessLabel = getWorkflowHarnessLabel(targetHarness);

  const defMap = new Map<string, MarkdownDefinition>(
    state.definitions.map((d) => [d.id, d]),
  );
  const stationMap = new Map(state.stations.map((s) => [s.id, s]));

  // 1. Empty canvas check
  if (state.stations.length === 0) {
    diagnostics.push({
      id: 'empty-pipeline',
      severity: 'warning',
      code: 'empty-pipeline',
      title: 'Pipeline has no stations',
      detail: 'Add at least one station from the Library or load a starter template to generate execution stages.',
      subjectName: state.workflow.title || 'Workflow',
      target: { kind: 'workflow' },
    });
  }

  // 2. Topological checks: cycles & isolated stations
  const topology = computeTopologicalStages(state.stations, state.edges);

  if (topology.hasCycle) {
    for (const stId of topology.cycleStationIds) {
      const station = stationMap.get(stId);
      const label = station?.label || stId;
      diagnostics.push({
        id: `cycle-${stId}`,
        severity: 'error',
        code: 'cycle',
        title: 'Circular dependency detected',
        detail: `"${label}" is part of a cycle. Remove a back-edge or document an explicit loop exit condition.`,
        subjectName: label,
        target: { kind: 'station', stationId: stId },
      });
      escalateSeverity(stationSeverity, stId, 'error');
    }
  }

  for (const stId of topology.disconnectedIds) {
    const station = stationMap.get(stId);
    const label = station?.label || stId;
    diagnostics.push({
      id: `isolated-${stId}`,
      severity: 'warning',
      code: 'isolated-station',
      title: 'Isolated station',
      detail: `"${label}" has no incoming or outgoing handoff edges.`,
      subjectName: label,
      target: { kind: 'station', stationId: stId },
    });
    escalateSeverity(stationSeverity, stId, 'warning');
  }

  // 3. Per-station checks: missing definitions, duplicate labels, unassigned agent/skills
  const hasGlobalAgent = state.workflow.globalAgentIds.some((id) => defMap.has(id));
  const hasGlobalSkill = state.workflow.globalSkillIds.some((id) => defMap.has(id));
  const seenTitles = new Map<string, string>();

  for (const station of state.stations) {
    const label = station.label.trim() || station.id;

    // Missing base station definition
    if (!defMap.has(station.definitionId)) {
      diagnostics.push({
        id: `missing-station-def-${station.id}`,
        severity: 'error',
        code: 'missing-definition',
        title: 'Missing station markdown definition',
        detail: `"${label}" references a station definition (${station.definitionId}) that no longer exists in the library.`,
        subjectName: label,
        target: { kind: 'station', stationId: station.id },
      });
      escalateSeverity(stationSeverity, station.id, 'error');
    }

    // Missing assigned agents or skills
    const missingAgents = station.agentIds.filter((id) => !defMap.has(id));
    if (missingAgents.length > 0) {
      diagnostics.push({
        id: `missing-agent-ref-${station.id}`,
        severity: 'error',
        code: 'missing-definition',
        title: 'Broken agent assignment',
        detail: `"${label}" references ${missingAgents.length} missing agent definition(s).`,
        subjectName: label,
        target: { kind: 'station', stationId: station.id },
      });
      escalateSeverity(stationSeverity, station.id, 'error');
    }

    const missingSkills = station.skillIds.filter((id) => !defMap.has(id));
    if (missingSkills.length > 0) {
      diagnostics.push({
        id: `missing-skill-ref-${station.id}`,
        severity: 'error',
        code: 'missing-definition',
        title: 'Broken skill assignment',
        detail: `"${label}" references ${missingSkills.length} missing skill definition(s).`,
        subjectName: label,
        target: { kind: 'station', stationId: station.id },
      });
      escalateSeverity(stationSeverity, station.id, 'error');
    }

    // Duplicate station titles
    const normalizedTitle = label.toLowerCase();
    if (seenTitles.has(normalizedTitle)) {
      diagnostics.push({
        id: `duplicate-title-${station.id}`,
        severity: 'warning',
        code: 'duplicate-station-title',
        title: 'Duplicate station name',
        detail: `Multiple stations are named "${label}". Give each station a unique label for unambiguous WORKFLOW.md steps.`,
        subjectName: label,
        target: { kind: 'station', stationId: station.id },
      });
      escalateSeverity(stationSeverity, station.id, 'warning');
    } else {
      seenTitles.set(normalizedTitle, station.id);
    }

    // Unassigned agent (neither local nor global)
    const validLocalAgents = station.agentIds.filter((id) => defMap.has(id));
    if (validLocalAgents.length === 0 && !hasGlobalAgent) {
      diagnostics.push({
        id: `unassigned-agent-${station.id}`,
        severity: 'warning',
        code: 'unassigned-agent',
        title: 'No AI agent assigned',
        detail: `"${label}" has no local agent and no workflow-wide agent to inherit.`,
        subjectName: label,
        target: { kind: 'station', stationId: station.id },
      });
      escalateSeverity(stationSeverity, station.id, 'warning');
    }

    // Unassigned skills (neither local nor global) — informational notice
    const validLocalSkills = station.skillIds.filter((id) => defMap.has(id));
    if (validLocalSkills.length === 0 && !hasGlobalSkill) {
      diagnostics.push({
        id: `unassigned-skill-${station.id}`,
        severity: 'info',
        code: 'unassigned-skill',
        title: 'No explicit skills assigned',
        detail: `"${label}" has no station or workflow-wide skills assigned. Either global skills from the ${harnessLabel} harness or no special skills will be used.`,
        subjectName: label,
        target: { kind: 'station', stationId: station.id },
      });
      escalateSeverity(stationSeverity, station.id, 'info');
    }
  }

  // 4. Edge checks: blank handoff condition labels
  for (const edge of state.edges) {
    const src = stationMap.get(edge.sourceId);
    const tgt = stationMap.get(edge.targetId);
    if (!src || !tgt) continue;
    if (!edge.label?.trim()) {
      const edgeName = `${src.label} → ${tgt.label}`;
      diagnostics.push({
        id: `empty-edge-${edge.id}`,
        severity: 'warning',
        code: 'empty-edge-label',
        title: 'Blank handoff condition',
        detail: `Edge "${edgeName}" has no handoff label explaining what artifact or gate triggers the next station.`,
        subjectName: edgeName,
        target: { kind: 'edge', edgeId: edge.id },
      });
      escalateSeverity(edgeSeverity, edge.id, 'warning');
    }
  }

  // 5. Frontmatter validity & workflow harness conformance on referenced agents & skills
  const referencedDefs = collectReferencedDefinitions(state);
  for (const def of referencedDefs) {
    if (def.kind !== 'agent' && def.kind !== 'skill') continue;
    const report = validateDefinitionFrontmatter(def.kind, def.content || '');
    if (!report.opencode.valid && !report.githubClaude.valid) {
      const firstErr = report.opencode.errors[0] || report.githubClaude.errors[0];
      diagnostics.push({
        id: `frontmatter-${def.id}`,
        severity: 'error',
        code: 'frontmatter-error',
        title: `Invalid ${def.kind} frontmatter`,
        detail: firstErr?.message || `"${def.name}" does not satisfy OpenCode or GitHub/Claude frontmatter schemas.`,
        subjectName: def.name,
        target: { kind: 'definition', definitionId: def.id },
      });
      continue;
    }

    const conformance = checkDefinitionHarnessConformance(def, targetHarness);
    if (!conformance.conforms) {
      diagnostics.push({
        id: `harness-mismatch-${def.id}`,
        severity: 'error',
        code: 'harness-mismatch',
        title: `Not compatible with ${harnessLabel}`,
        detail:
          conformance.reasons[0] ||
          `"${def.name}" does not conform to ${harnessLabel} frontmatter standards.`,
        subjectName: def.name,
        target: { kind: 'definition', definitionId: def.id },
      });
    }
  }

  // Sort deterministically: errors -> warnings -> info
  diagnostics.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);

  const errorCount = diagnostics.filter((d) => d.severity === 'error').length;
  const warningCount = diagnostics.filter((d) => d.severity === 'warning').length;
  const infoCount = diagnostics.filter((d) => d.severity === 'info').length;

  return {
    diagnostics,
    errorCount,
    warningCount,
    infoCount,
    stationSeverity,
    edgeSeverity,
  };
}
