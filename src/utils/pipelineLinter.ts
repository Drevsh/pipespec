import type { MarkdownDefinition, PipelineState, WorkflowHarness } from '../types/pipeline';
import {
  analyzeArtifactContracts,
  type StationArtifactContract,
} from './artifactContracts';
import {
  checkDefinitionHarnessConformance,
  getWorkflowHarnessLabel,
  validateDefinitionFrontmatter,
} from './frontmatterValidator';
import {
  checkMcpServerHarnessCompatibility,
  type McpConfigTarget,
} from './mcpConfig';
import { getSkillAttachedFiles } from './skillAttachments';
import { collectReferencedDefinitions, computeTopologicalStages } from './workflowGenerator';
import { findUndefinedVariables } from './workflowVariables';

export type LintSeverity = 'error' | 'warning' | 'info';

export type LintRuleCode =
  | 'cycle'
  | 'missing-definition'
  | 'frontmatter-error'
  | 'harness-mismatch'
  | 'mcp-harness-mismatch'
  | 'mcp-schema-warning'
  | 'isolated-station'
  | 'unassigned-agent'
  | 'unassigned-skill'
  | 'empty-edge-label'
  | 'duplicate-station-title'
  | 'empty-pipeline'
  | 'missing-artifact-input'
  | 'unbounded-retry'
  | 'undefined-variable'
  | 'missing-skill-file';

export type LintTarget =
  | { kind: 'station'; stationId: string }
  | { kind: 'edge'; edgeId: string }
  | { kind: 'definition'; definitionId: string }
  | { kind: 'mcp'; serverId: string; preferredTab?: McpConfigTarget }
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
  artifactContracts: Record<string, StationArtifactContract>;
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
  const artifactContracts = analyzeArtifactContracts(state);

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
        detail: `"${label}" is part of a cycle. Mark the back-edge as a bounded Retry Loop or remove the circular link.`,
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

  // 3. Per-station checks: missing definitions, duplicate labels, unassigned agent/skills, artifact contracts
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

    // Artifact input contract check
    const contract = artifactContracts[station.id];
    if (contract && contract.missingInputs.length > 0) {
      diagnostics.push({
        id: `missing-artifact-${station.id}`,
        severity: 'warning',
        code: 'missing-artifact-input',
        title: 'Missing upstream artifact',
        detail: `"${label}" expects ${contract.missingInputs.map((i) => `"${i}"`).join(', ')}, which is not declared in any upstream station's outputs.`,
        subjectName: label,
        target: { kind: 'station', stationId: station.id },
      });
      escalateSeverity(stationSeverity, station.id, 'warning');
    }
  }

  // 4. Edge checks: blank handoff labels & unbounded retry loops
  for (const edge of state.edges) {
    const src = stationMap.get(edge.sourceId);
    const tgt = stationMap.get(edge.targetId);
    if (!src || !tgt) continue;
    const edgeName = `${src.label} → ${tgt.label}`;

    const hasStructuredCondition =
      (edge.conditionType && edge.conditionType !== 'default') || Boolean(edge.requiresApproval);

    if (!edge.label?.trim() && !hasStructuredCondition) {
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

    if (edge.conditionType === 'retry' && (!edge.maxRetries || edge.maxRetries < 1)) {
      diagnostics.push({
        id: `unbounded-retry-${edge.id}`,
        severity: 'warning',
        code: 'unbounded-retry',
        title: 'Unbounded retry loop',
        detail: `Retry edge "${edgeName}" has no retry limit. Set Max Retries (e.g. 2) so agents escalate instead of looping indefinitely.`,
        subjectName: edgeName,
        target: { kind: 'edge', edgeId: edge.id },
      });
      escalateSeverity(edgeSeverity, edge.id, 'warning');
    }
  }

  // 5. Undefined workflow variable references
  const undefinedVars = findUndefinedVariables(state);
  for (const usage of undefinedVars) {
    const subjectName = `{{${usage.key}}}`;
    diagnostics.push({
      id: `undef-var-${usage.key}-${usage.target.kind}-${
        usage.target.kind === 'station'
          ? usage.target.stationId
          : usage.target.kind === 'edge'
            ? usage.target.edgeId
            : 'wf'
      }`,
      severity: 'warning',
      code: 'undefined-variable',
      title: `Undefined variable {{${usage.key}}}`,
      detail: `${usage.location} references "{{${usage.key}}}", which is not defined under Workflow Variables.`,
      subjectName,
      target: usage.target,
    });
    if (usage.target.kind === 'station') {
      escalateSeverity(stationSeverity, usage.target.stationId, 'warning');
    } else if (usage.target.kind === 'edge') {
      escalateSeverity(edgeSeverity, usage.target.edgeId, 'warning');
    }
  }

  // 6. Frontmatter validity & workflow harness conformance on referenced agents & skills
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

  // 6b. Referenced skill binary attachments: warn if any linked binary file is missing from library
  const binaryFileIds = new Set((state.binaryFiles || []).map((f) => f.id));
  for (const def of referencedDefs) {
    if (def.kind !== 'skill') continue;
    for (const attachment of getSkillAttachedFiles(def)) {
      if (!binaryFileIds.has(attachment.binaryFileId)) {
        diagnostics.push({
          id: `missing-skill-file-${def.id}-${attachment.binaryFileId}`,
          severity: 'warning',
          code: 'missing-skill-file',
          title: 'Missing file attached to skill',
          detail: `Skill "${def.name}" references attached file "${attachment.relativePath || attachment.binaryFileId}" (${attachment.binaryFileId}), which is unavailable in the Files library.`,
          subjectName: def.name,
          target: { kind: 'definition', definitionId: def.id },
        });
      }
    }
  }

  // 7. Assigned MCP servers: check workflow harness support & schema conformance
  const mcpMap = new Map((state.mcpServers || []).map((s) => [s.id, s]));
  const preferredMcpTab: McpConfigTarget = targetHarness === 'opencode' ? 'opencode' : 'github';
  for (const mcpId of state.workflow.mcpServerIds || []) {
    const server = mcpMap.get(mcpId);
    if (!server) continue;
    const compat = checkMcpServerHarnessCompatibility(server, targetHarness);
    if (!compat.supported) {
      diagnostics.push({
        id: `mcp-harness-mismatch-${server.id}`,
        severity: 'warning',
        code: 'mcp-harness-mismatch',
        title: `MCP server not configured for ${harnessLabel}`,
        detail: `"${server.name}" (${server.key}) does not have a ${
          targetHarness === 'opencode'
            ? 'OpenCode (opencode.json)'
            : 'GitHub Copilot (.vscode/mcp.json)'
        } JSON configuration and will be skipped when exporting for ${harnessLabel}.`,
        subjectName: server.name,
        target: { kind: 'mcp', serverId: server.id, preferredTab: preferredMcpTab },
      });
    } else if (compat.hasSchemaWarnings) {
      diagnostics.push({
        id: `mcp-schema-warning-${server.id}`,
        severity: 'warning',
        code: 'mcp-schema-warning',
        title: `MCP JSON schema warning (${harnessLabel})`,
        detail: compat.warnings[0] || `"${server.name}" has schema warnings for ${harnessLabel}.`,
        subjectName: server.name,
        target: { kind: 'mcp', serverId: server.id, preferredTab: preferredMcpTab },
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
    artifactContracts,
  };
}
