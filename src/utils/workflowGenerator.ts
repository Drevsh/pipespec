import type {
  BinaryFileAsset,
  CanvasStation,
  ExportFileEntry,
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  PipelineState,
} from '../types/pipeline.ts';
import { getStationWidth } from '../features/canvas/canvasGeometry.ts';
import {
  collectReferencedBinaryFiles,
  formatBinaryFileSize,
  resolveBinaryExportPaths,
} from './binaryFiles.ts';
import {
  deduplicateExportPath,
  getHarnessPresetMeta,
  resolveDefinitionExportPath,
} from './harnessPresets.ts';
import { slugify } from './markdownParser.ts';
import {
  buildMcpExportFiles,
  evaluateMcpServer,
  getMcpConfigPathsForHarness,
  summarizeMcpServerTarget,
} from './mcpConfig.ts';
import { substituteVariables } from './workflowVariables.ts';
import { networkPolicyMarkdown, parseNetworkPolicy } from './networkPolicy.ts';
import {
  getSkillAttachedFiles,
  resolveSkillAttachmentExportPaths,
} from './skillAttachments.ts';
import { applyMandatoryWorkflowPolicies, getWorkflowPolicyIds, workflowPolicyExportContent } from './workflowPolicies.ts';

export interface TopologyResult {
  stages: CanvasStation[][];
  ordered: CanvasStation[];
  hasCycle: boolean;
  cycleStationIds: string[];
  disconnectedIds: string[];
}

export const CANVAS_GRID_SIZE = 24;

export function snapToGrid(value: number, gridSize: number = CANVAS_GRID_SIZE): number {
  return Math.round(value / gridSize) * gridSize;
}

export function computeTopologicalStages(
  stations: CanvasStation[],
  edges: PipelineEdge[],
): TopologyResult {
  const stationMap = new Map<string, CanvasStation>(stations.map((s) => [s.id, s]));
  const inDegree = new Map<string, number>();
  const adjacency = new Map<string, string[]>();
  const connectedIds = new Set<string>();

  for (const s of stations) {
    inDegree.set(s.id, 0);
    adjacency.set(s.id, []);
  }

  for (const edge of edges) {
    if (!stationMap.has(edge.sourceId) || !stationMap.has(edge.targetId)) {
      continue;
    }
    if (edge.sourceId === edge.targetId) {
      continue;
    }
    connectedIds.add(edge.sourceId);
    connectedIds.add(edge.targetId);

    // Explicit retry back-edges are bounded feedback loops, excluded from forward DAG ordering
    if (edge.conditionType === 'retry') {
      continue;
    }

    const targets = adjacency.get(edge.sourceId)!;
    if (!targets.includes(edge.targetId)) {
      targets.push(edge.targetId);
      inDegree.set(edge.targetId, (inDegree.get(edge.targetId) || 0) + 1);
    }
  }

  const disconnectedIds =
    stations.length > 1
      ? stations.filter((s) => !connectedIds.has(s.id)).map((s) => s.id)
      : [];

  // Deterministic tie-breaking by canvas x then y then label
  const compareStations = (a: CanvasStation, b: CanvasStation) =>
    a.x - b.x || a.y - b.y || a.label.localeCompare(b.label);

  const stages: CanvasStation[][] = [];
  const ordered: CanvasStation[] = [];
  const remaining = new Map(inDegree);

  let frontier = stations
    .filter((s) => (remaining.get(s.id) || 0) === 0)
    .sort(compareStations);

  const visited = new Set<string>();

  while (frontier.length > 0) {
    stages.push(frontier);
    const nextFrontier: CanvasStation[] = [];

    for (const node of frontier) {
      visited.add(node.id);
      ordered.push(node);
      for (const neighborId of adjacency.get(node.id) || []) {
        const nextDeg = (remaining.get(neighborId) || 0) - 1;
        remaining.set(neighborId, nextDeg);
        if (nextDeg === 0 && !visited.has(neighborId)) {
          nextFrontier.push(stationMap.get(neighborId)!);
        }
      }
    }

    frontier = nextFrontier.sort(compareStations);
  }

  const cycleStations = stations
    .filter((s) => !visited.has(s.id))
    .sort(compareStations);

  if (cycleStations.length > 0) {
    stages.push(cycleStations);
    ordered.push(...cycleStations);
  }

  return {
    stages,
    ordered,
    hasCycle: cycleStations.length > 0,
    cycleStationIds: cycleStations.map((s) => s.id),
    disconnectedIds,
  };
}

export function autoLayoutStations(
  stations: CanvasStation[],
  edges: PipelineEdge[],
): CanvasStation[] {
  if (stations.length === 0) {
    return [];
  }

  const { stages } = computeTopologicalStages(stations, edges);
  const colSpacing = 432; // 18 * 24
  const rowSpacing = 240; // 10 * 24
  const startX = 48; // 2 * 24
  const startY = 72; // 3 * 24

  const maxRows = Math.max(...stages.map((stage) => stage.length), 1);
  const totalHeight = (maxRows - 1) * rowSpacing;

  const updatedPositions = new Map<string, { x: number; y: number }>();

  let columnX = startX;
  stages.forEach((stage) => {
    const stageHeight = (stage.length - 1) * rowSpacing;
    const verticalOffset = snapToGrid((totalHeight - stageHeight) / 2);
    stage.forEach((station, rowIdx) => {
      updatedPositions.set(station.id, {
        x: columnX,
        y: snapToGrid(startY + verticalOffset + rowIdx * rowSpacing),
      });
      const widest = Math.max(...stage.map(getStationWidth), 0);
      columnX += Math.ceil(Math.max(colSpacing, widest + 196) / CANVAS_GRID_SIZE) * CANVAS_GRID_SIZE;
    });
  });

  return stations.map((station) => {
    const pos = updatedPositions.get(station.id);
    return pos ? { ...station, x: pos.x, y: pos.y } : station;
  });
}

function mermaidSafeId(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_]/g, '_');
  return /^[a-zA-Z]/.test(cleaned) ? cleaned : `n_${cleaned}`;
}

function escapeMermaidLabel(label: string): string {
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
  resolveText: (text: string) => string = (t) => t,
): string {
  const parts: string[] = [];
  const condLabel = formatEdgeConditionLabel(edge);
  if (condLabel) parts.push(condLabel);
  if (edge.requiresApproval) parts.push('Approval gate');
  const rawLabel = edge.label?.trim();
  if (rawLabel) parts.push(resolveText(rawLabel));
  return parts.join(' · ');
}

export interface WorkflowMarkdownOptions {
  harness?: ExportHarnessPreset;
  resolveVariables?: boolean;
  /** Optional pre-resolved map of BinaryFileAsset.id -> archive path (e.g., `files/spec.pdf`). */
  binaryExportPaths?: Map<string, string>;
  definitionExportPaths?: Map<string, string>;
  skillAttachmentPaths?: Map<
    string,
    Array<{ asset: BinaryFileAsset; exportPath: string; relativePath: string }>
  >;
}

function relativeDefinitionPath(
  def: MarkdownDefinition,
  harness: ExportHarnessPreset = 'generic',
): string {
  return resolveDefinitionExportPath(def, harness);
}

function formatAttachedBinaryFileBullet(
  asset: BinaryFileAsset,
  archivePath: string,
  resolveText: (text: string) => string,
): string {
  const metaParts: string[] = [`\`${archivePath}\``];
  if (asset.mimeType) {
    metaParts.push(`\`${asset.mimeType}\``);
  }
  metaParts.push(formatBinaryFileSize(asset.sizeBytes));
  const desc = asset.description?.trim() ? resolveText(asset.description.trim()) : '';
  return `- **${asset.name}** (${metaParts.join(', ')})${desc ? ` — ${desc}` : ''}`;
}

export function generateWorkflowMarkdown(
  state: PipelineState,
  options: WorkflowMarkdownOptions = {},
): string {
  const harness: ExportHarnessPreset = options.harness || 'generic';
  const harnessMeta = getHarnessPresetMeta(harness);
  const variables = (state.workflow.variables || []).filter((v) => v.key.trim().length > 0);
  const resolveText = (text: string): string =>
    options.resolveVariables ? substituteVariables(text, variables) : text;

  const defMap = new Map<string, MarkdownDefinition>(
    state.definitions.map((d) => [d.id, d]),
  );
  const stationMap = new Map<string, CanvasStation>(
    state.stations.map((s) => [s.id, s]),
  );
  const topology = computeTopologicalStages(state.stations, state.edges);

  const globalAgents = state.workflow.globalAgentIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const globalSkills = state.workflow.globalSkillIds
    .map((id) => defMap.get(id))
    .filter((d): d is MarkdownDefinition => Boolean(d));
  const binaryFileMap = new Map<string, BinaryFileAsset>(
    (state.binaryFiles || []).map((f) => [f.id, f]),
  );
  const referencedBinaryFiles = collectReferencedBinaryFiles(state);
  const binaryExportPaths =
    options.binaryExportPaths ?? resolveBinaryExportPaths(referencedBinaryFiles);
  const resolveBinaryPath = (asset: BinaryFileAsset): string =>
    binaryExportPaths.get(asset.id) || `files/${asset.filename}`;
  const globalBinaryFiles = (state.workflow.globalBinaryFileIds || [])
    .map((id) => binaryFileMap.get(id))
    .filter((f): f is BinaryFileAsset => Boolean(f));

  const getSkillAttachmentPathsForSkill = (
    skill: MarkdownDefinition,
  ): Array<{ asset: BinaryFileAsset; exportPath: string; relativePath: string }> => {
    if (options.skillAttachmentPaths?.has(skill.id)) {
      return options.skillAttachmentPaths.get(skill.id) || [];
    }
    const attachments = getSkillAttachedFiles(skill);
    if (attachments.length === 0) return [];
    const skillPath = options.definitionExportPaths?.get(skill.id) || relativeDefinitionPath(skill, harness);
    return resolveSkillAttachmentExportPaths(skillPath, attachments, binaryFileMap, new Set([skillPath]));
  };
  const mcpServerMap = new Map<string, McpServerConfig>(
    (state.mcpServers || []).map((s) => [s.id, s]),
  );
  const assignedMcpServers = (state.workflow.mcpServerIds || [])
    .map((id) => mcpServerMap.get(id))
    .filter((s): s is McpServerConfig => Boolean(s));
  const workflowPolicies = getWorkflowPolicyIds(state.workflow, state.definitions)
    .map((id) => defMap.get(id))
    .filter((def): def is MarkdownDefinition => Boolean(def && def.kind === 'workflow'));

  const title = state.workflow.title.trim() || 'Untitled AI Pipeline';
  const slug = slugify(state.workflow.slug || title);

  const lines: string[] = [];

  // YAML Frontmatter
  lines.push('---');
  lines.push(`id: "${slug}"`);
  lines.push(`name: "${title.replace(/"/g, '\\"')}"`);
  lines.push(`slug: "${slug}"`);
  lines.push(`type: workflow`);
  if (harness !== 'generic') {
    lines.push(`target_harness: ${harness}`);
  }
  lines.push(`station_count: ${state.stations.length}`);
  lines.push(`edge_count: ${state.edges.length}`);
  const optionalStations = state.stations.filter((station) => station.optional === true);
  if (optionalStations.length > 0) {
    lines.push('optional_station_nodes:');
    for (const station of optionalStations) {
      lines.push(`  - ${mermaidSafeId(station.id)}`);
    }
  }
  if (variables.length > 0) {
    lines.push('variables:');
    for (const v of variables) {
      lines.push(`  ${v.key.trim()}: "${v.defaultValue.replace(/"/g, '\\"')}"`);
    }
  }
  if (globalAgents.length > 0) {
    lines.push('global_agents:');
    for (const agent of globalAgents) {
      lines.push(`  - ${relativeDefinitionPath(agent, harness)}`);
    }
  }
  if (globalSkills.length > 0) {
    lines.push('global_skills:');
    for (const skill of globalSkills) {
      lines.push(`  - ${relativeDefinitionPath(skill, harness)}`);
    }
    if (workflowPolicies.length > 0) {
      lines.push('workflow_policies:');
      for (const policy of workflowPolicies) {
        lines.push(`  - ${options.definitionExportPaths?.get(policy.id) || relativeDefinitionPath(policy, harness)}`);
      }
    }
  }
  if (globalBinaryFiles.length > 0) {
    lines.push('global_files:');
    for (const asset of globalBinaryFiles) {
      lines.push(`  - ${resolveBinaryPath(asset)}`);
    }
  }
  if (assignedMcpServers.length > 0) {
    lines.push('mcp_servers:');
    for (const server of assignedMcpServers) {
      lines.push(`  - ${server.key}`);
    }
  }
  lines.push('---');
  lines.push('');

  // Title & Overview
  lines.push(`# ${title}`);
  lines.push('');
  if (state.workflow.description.trim()) {
    lines.push(resolveText(state.workflow.description.trim()));
    lines.push('');
  }

  lines.push(...networkPolicyMarkdown(state.workflow.networkPolicy));

  for (const policy of workflowPolicies) {
    lines.push(`> Base workflow guidance attached from \`${options.definitionExportPaths?.get(policy.id) || relativeDefinitionPath(policy, harness)}\` (${policy.name}).`);
    lines.push('');
  }

  // Workflow Variables Table
  if (variables.length > 0) {
    lines.push('## Workflow Variables');
    lines.push('');
    lines.push('| Variable | Default Value | Description |');
    lines.push('| --- | --- | --- |');
    for (const v of variables) {
      const key = `\`{{${v.key.trim()}}}\``;
      const val = v.defaultValue ? `\`${v.defaultValue.replace(/\|/g, '\\|')}\`` : '_empty_';
      const desc = (v.description || '—').replace(/\|/g, '\\|');
      lines.push(`| ${key} | ${val} | ${desc} |`);
    }
    lines.push('');
  }

  // Global Workflow Scope
  lines.push('## Workflow-Wide Assignments');
  lines.push('');
  if (
    globalAgents.length === 0 &&
    globalSkills.length === 0 &&
    globalBinaryFiles.length === 0 &&
    assignedMcpServers.length === 0
  ) {
    lines.push('No global agents, skills, attached files, or MCP servers are assigned to the entire workflow. Execution follows each station’s local assignments.');
    lines.push('');
  } else {
    if (globalAgents.length > 0) {
      lines.push('### Global AI Agents');
      lines.push('');
      for (const agent of globalAgents) {
        lines.push(`- **${agent.name}** (\`${relativeDefinitionPath(agent, harness)}\`) — ${agent.description}`);
      }
      lines.push('');
    }

    if (globalSkills.length > 0) {
      lines.push('### Global Skills');
      lines.push('');
      for (const skill of globalSkills) {
        const skillPath = options.definitionExportPaths?.get(skill.id) || relativeDefinitionPath(skill, harness);
        const skillFiles = getSkillAttachmentPathsForSkill(skill);
        const fileSuffix =
          skillFiles.length > 0
            ? ` (bundled files: ${skillFiles.map((f) => `\`${f.exportPath}\``).join(', ')})`
            : '';
        lines.push(`- **${skill.name}** (\`${skillPath}\`)${fileSuffix} — ${skill.description}`);
      }
      lines.push('');
    }

    const globalSkillFiles = globalSkills.flatMap((skill) =>
      getSkillAttachmentPathsForSkill(skill).map((item) => ({ ...item, skillName: skill.name })),
    );

    if (globalBinaryFiles.length > 0 || globalSkillFiles.length > 0) {
      lines.push('### Attached Files');
      lines.push('');
      lines.push('Review the file descriptions below to decide which reference or binary files should be read during execution.');
      lines.push('');
      for (const asset of globalBinaryFiles) {
        lines.push(formatAttachedBinaryFileBullet(asset, resolveBinaryPath(asset), resolveText));
      }
      for (const item of globalSkillFiles) {
        const desc = item.asset.description?.trim()
          ? ` — ${resolveText(item.asset.description.trim())}`
          : '';
        lines.push(
          `- **${item.asset.name}** (\`${item.exportPath}\`, ${formatBinaryFileSize(item.asset.sizeBytes)}, via skill **${item.skillName}**)${desc}`,
        );
      }
      lines.push('');
    }

    if (assignedMcpServers.length > 0) {
      const configPaths = getMcpConfigPathsForHarness(harness, true)
        .map((p) => `\`${p}\``)
        .join(', ');
      lines.push('### MCP Servers');
      lines.push('');
      lines.push(`Local MCP configuration exported to ${configPaths}.`);
      lines.push('');
      for (const server of assignedMcpServers) {
        const evalRes = evaluateMcpServer(server);
        const targetLabel =
          evalRes.supportsOpenCode && evalRes.supportsGithub
            ? 'OpenCode & GitHub Copilot'
            : evalRes.supportsOpenCode
              ? 'OpenCode only'
              : evalRes.supportsGithub
                ? 'GitHub Copilot only'
                : 'Unconfigured';
        const target = summarizeMcpServerTarget(server);
        lines.push(
          `- **${server.name}** (\`${server.key}\`, ${targetLabel}) — \`${target}\`${server.description ? ` — ${server.description}` : ''}`,
        );
      }
      lines.push('');
    }
  }

  // Topology & Execution Graph
  lines.push('## Pipeline Topology');
  lines.push('');

  if (state.stations.length === 0) {
    lines.push('_No stations have been added to the canvas yet. Add stations and connect edges to generate execution steps._');
    lines.push('');
  } else {
    if (topology.hasCycle) {
      const cycleNames = topology.cycleStationIds
        .map((id) => stationMap.get(id)?.label || id)
        .join(', ');
      lines.push(`> **Note on cyclic transitions:** Feedback loop detected involving: ${cycleNames}. Agents must define a clear termination criterion before looping.`);
      lines.push('');
    }

    if (topology.disconnectedIds.length > 0) {
      const isolatedNames = topology.disconnectedIds
        .map((id) => stationMap.get(id)?.label || id)
        .join(', ');
      lines.push(`> **Unconnected stations:** ${isolatedNames}. Connect these stations or treat them as standalone entry points.`);
      lines.push('');
    }

    lines.push('```mermaid');
    lines.push('flowchart LR');
    for (const station of topology.ordered) {
      const nodeId = mermaidSafeId(station.id);
      lines.push(`  ${nodeId}["${escapeMermaidLabel(station.label)}"]`);
    }
    for (const edge of state.edges) {
      if (!stationMap.has(edge.sourceId) || !stationMap.has(edge.targetId)) {
        continue;
      }
      const src = mermaidSafeId(edge.sourceId);
      const tgt = mermaidSafeId(edge.targetId);
      const arrow = edge.conditionType === 'retry' ? '-.->' : '-->';
      const summary = formatEdgeSummary(edge, resolveText);
      if (summary) {
        lines.push(`  ${src} ${arrow}|"${escapeMermaidLabel(summary)}"| ${tgt}`);
      } else {
        lines.push(`  ${src} ${arrow} ${tgt}`);
      }
    }
    lines.push('```');
    lines.push('');

    // Stage summary
    lines.push('### Execution Stages');
    lines.push('');
    topology.stages.forEach((stage, idx) => {
      const parallelNote = stage.length > 1 ? ' *(parallelizable)*' : '';
      const names = stage.map((s) => `**${s.label}**${s.optional === true ? ' (optional)' : ''}`).join(', ');
      lines.push(`${idx + 1}. Stage ${idx + 1}${parallelNote}: ${names}`);
    });
    lines.push('');

    // Detailed Station Specifications
    lines.push('## Station Specifications');
    lines.push('');

    topology.ordered.forEach((station, idx) => {
      const stationDef = defMap.get(station.definitionId);
      const incoming = state.edges.filter((e) => e.targetId === station.id);
      const outgoing = state.edges.filter((e) => e.sourceId === station.id);
      const assignedAgents = station.agentIds
        .map((id) => defMap.get(id))
        .filter((d): d is MarkdownDefinition => Boolean(d));
      const assignedSkills = station.skillIds
        .map((id) => defMap.get(id))
        .filter((d): d is MarkdownDefinition => Boolean(d));
      const assignedFiles = (station.binaryFileIds || [])
        .map((id) => binaryFileMap.get(id))
        .filter((f): f is BinaryFileAsset => Boolean(f));

      lines.push(`### ${idx + 1}. ${station.label}`);
      lines.push('');
      lines.push(`- **Station ID:** \`${station.id}\``);
      lines.push(`- **Execution:** ${station.optional === true ? 'Optional; may be skipped only when not applicable. Record the reason and verify downstream inputs.' : 'Required when reached by the workflow transition conditions.'}`);
      if (stationDef) {
        lines.push(`- **Station Definition:** \`${relativeDefinitionPath(stationDef, harness)}\``);
      }

      if (stationDef?.inputs && stationDef.inputs.length > 0) {
        lines.push(`- **Expected Inputs:** ${stationDef.inputs.map((i) => `\`${i}\``).join(', ')}`);
      }
      if (stationDef?.outputs && stationDef.outputs.length > 0) {
        lines.push(`- **Declared Outputs:** ${stationDef.outputs.map((o) => `\`${o}\``).join(', ')}`);
      }

      if (incoming.length > 0) {
        const upstreams = incoming
          .map((e) => {
            const src = stationMap.get(e.sourceId);
            const name = src ? src.label : e.sourceId;
            const summary = formatEdgeSummary(e, resolveText);
            return summary ? `${name} (*${summary}*)` : name;
          })
          .join(', ');
        lines.push(`- **Upstream Inputs From:** ${upstreams}`);
      } else {
        lines.push(`- **Upstream Inputs From:** Pipeline Entry`);
      }

      if (outgoing.length > 0) {
        const downstreams = outgoing
          .map((e) => {
            const tgt = stationMap.get(e.targetId);
            const name = tgt ? tgt.label : e.targetId;
            const summary = formatEdgeSummary(e, resolveText);
            return summary ? `${name} (*${summary}*)` : name;
          })
          .join(', ');
        lines.push(`- **Hands Off To:** ${downstreams}`);
      } else {
        lines.push(`- **Hands Off To:** Pipeline Output (Terminal Station)`);
      }

      if (assignedAgents.length > 0) {
        const agentRefs = assignedAgents
          .map((a) => `**${a.name}** (\`${relativeDefinitionPath(a, harness)}\`)`)
          .join(', ');
        lines.push(`- **Assigned AI Agents:** ${agentRefs}`);
      } else if (globalAgents.length > 0) {
        lines.push(`- **Assigned AI Agents:** Inherits global workflow agents`);
      } else {
        lines.push(`- **Assigned AI Agents:** Unassigned (default orchestrator)`);
      }

      if (assignedSkills.length > 0) {
        const skillRefs = assignedSkills
          .map((sk) => {
            const skillPath = options.definitionExportPaths?.get(sk.id) || relativeDefinitionPath(sk, harness);
            const skillFiles = getSkillAttachmentPathsForSkill(sk);
            const suffix =
              skillFiles.length > 0
                ? ` [files: ${skillFiles.map((f) => `\`${f.exportPath}\``).join(', ')}]`
                : '';
            return `**${sk.name}** (\`${skillPath}\`)${suffix}`;
          })
          .join(', ');
        lines.push(`- **Assigned Skills:** ${skillRefs}`);
      } else {
        lines.push(`- **Assigned Skills:** None beyond global workflow skills`);
      }

      const stationSkillFiles = assignedSkills.flatMap((sk) =>
        getSkillAttachmentPathsForSkill(sk).map((item) => ({ ...item, skillName: sk.name })),
      );

      if (assignedFiles.length > 0 || stationSkillFiles.length > 0) {
        lines.push('- **Attached Files:**');
        for (const asset of assignedFiles) {
          lines.push(
            `  ${formatAttachedBinaryFileBullet(asset, resolveBinaryPath(asset), resolveText)}`,
          );
        }
        for (const item of stationSkillFiles) {
          const desc = item.asset.description?.trim()
            ? ` — ${resolveText(item.asset.description.trim())}`
            : '';
          lines.push(
            `  - **${item.asset.name}** (\`${item.exportPath}\`, ${formatBinaryFileSize(item.asset.sizeBytes)}, via skill **${item.skillName}**)${desc}`,
          );
        }
      }

      if (stationDef?.description) {
        lines.push('');
        lines.push(stationDef.description);
      }

      if (station.notes?.trim()) {
        lines.push('');
        lines.push(`**Station Run Notes:** ${resolveText(station.notes.trim())}`);
      }

      if (state.workflow.inlineDefinitions && stationDef) {
        lines.push('');
        lines.push('<details>');
        lines.push(`<summary>Inline Station Definition (${relativeDefinitionPath(stationDef, harness)})</summary>`);
        lines.push('');
        lines.push(stationDef.content.trim());
        lines.push('');
        lines.push('</details>');
      }

      lines.push('');
    });
  }

  // Execution Protocol for AI Agents
  lines.push('## Agent Execution Protocol');
  lines.push('');
  if (harness !== 'generic') {
    lines.push(`> **Target Harness:** ${harnessMeta.label} (\`${harnessMeta.layoutHint}\`)`);
    lines.push('');
  }
  lines.push('1. Load all global agent and skill definitions listed under **Workflow-Wide Assignments** before starting Stage 1.');
  lines.push('2. Execute stations in stage order. Stations sharing a stage with independent inputs may run in parallel.');
  lines.push('3. For each station, read its station markdown file along with every assigned agent and skill markdown file referenced above.');
  lines.push('4. Validate handoff conditions on outgoing edges before advancing artifacts to downstream stations.');
  if (referencedBinaryFiles.length > 0) {
    lines.push('5. Check the path, file type, and description of any **Attached Files** listed globally or per station to decide whether they are relevant before reading or parsing them.');
  }
  lines.push('');
  lines.push('### Optional Stations & Failure Remediation');
  lines.push('');
  lines.push('- Assess applicability before starting an optional station, using the task, station definition, run notes, and available inputs. If applicability is unclear, ask the human rather than guessing.');
  lines.push('- Skip an optional station only when it is not applicable. Record it as `skipped` with a concrete reason in the run file. A failed station is not a not-applicable station and must not be relabeled as skipped.');
  lines.push('- A skip does not produce outputs or count as a successful execution. Before advancing, verify that downstream required inputs are available and transition conditions are satisfied; never fabricate outputs or assume an on-pass edge passed.');
  lines.push('- If any station fails, record the error and affected artifacts immediately. Follow only explicitly configured failure branches and bounded retries, respecting existing approval gates. Do not continue dependent stations with invalid or missing inputs.');
  lines.push('- When no permitted recovery applies, retries are exhausted, or remediation needs authorization, mark the run `awaiting_approval`, pause affected work, and request human approval with the failure, impact, and proposed remediation. Record the decision before retrying or changing course; never approve on the human’s behalf.');

  lines.push('');
  lines.push('### Run Checkpoint & Unexpected-Error Recovery');
  lines.push('');
  const runPath = `.pipespec/runs/${slug}.json`;
  lines.push(`- Before executing any station, create or resume \`${runPath}\` relative to the workspace root. This file is maintained by the harness, not by the editor. Use the following initial structure:`);
  lines.push('');
  lines.push('```json');
  lines.push(JSON.stringify({
    workflow_id: slug,
    run_id: '<unique run ID>',
    status: 'pending',
    current_station_ids: [],
    updated_at: '<ISO 8601 timestamp>',
    stations: Object.fromEntries(topology.ordered.map((station) => [station.id, {
      status: 'pending',
      attempts: 0,
      outputs: [],
      reason: null,
      error: null,
    }])),
    approvals: [],
  }, null, 2));
  lines.push('```');
  lines.push('');
  lines.push('- Before each station starts, persist its `running` status, increment `attempts`, and add its exact Station ID to `current_station_ids`. Update the file before invoking tools, including when the next station begins.');
  lines.push('- After each completion, skip, failure, or approval decision, persist the station status (`completed`, `skipped`, or `failed`), real output paths, skip reason or error, and an updated timestamp. Remove finished stations from `current_station_ids`. Record approval decisions and their scope in `approvals`.');
  lines.push('- Set the run status to `running`, `awaiting_approval`, `interrupted`, or `completed` as appropriate. Mark it completed only when all reached required stations succeeded and every skip or untaken branch is explained.');
  lines.push('- A single orchestrator owns checkpoint writes. Serialize updates from parallel agents and preserve all active IDs; atomically replace the file using a temporary file in the same directory. If a checkpoint write fails, stop and report it instead of continuing without recoverable state.');
  lines.push('- After an unexpected interruption, read the existing run file and this workflow before doing more work. Verify workflow identity, recorded approvals, completed outputs, and any side effects of stations still marked running. Do not blindly replay completed work or non-idempotent operations; request human review if state is uncertain.');
  lines.push('- Resume at the earliest unfinished applicable station whose dependencies and gates are satisfied, preserving valid progress. If the specification changed or the checkpoint is invalid, stop and request human reconciliation. For a separate new run, archive the old checkpoint and use a new run ID rather than overwriting it silently.');

  // Approval Gates & Retry Policies
  const gatedOrRetryEdges = state.edges.filter(
    (e) =>
      stationMap.has(e.sourceId) &&
      stationMap.has(e.targetId) &&
      (e.requiresApproval || e.conditionType === 'retry' || e.conditionType === 'on-fail'),
  );
  if (gatedOrRetryEdges.length > 0) {
    lines.push('');
    lines.push('### Approval Gates & Branch Policies');
    lines.push('');
    for (const edge of gatedOrRetryEdges) {
      const srcName = stationMap.get(edge.sourceId)?.label || edge.sourceId;
      const tgtName = stationMap.get(edge.targetId)?.label || edge.targetId;
      const notes: string[] = [];
      if (edge.conditionType === 'retry') {
        const max = edge.maxRetries && edge.maxRetries > 0 ? edge.maxRetries : 2;
        notes.push(`Retry loop back to **${tgtName}** (maximum ${max} attempt${max === 1 ? '' : 's'} before escalating to human)`);
      } else if (edge.conditionType === 'on-fail') {
        notes.push(`Failure branch to **${tgtName}**`);
      }
      if (edge.requiresApproval) {
        const prompt = edge.approvalPrompt?.trim()
          ? ` — "${resolveText(edge.approvalPrompt.trim())}"`
          : '';
        notes.push(`Requires explicit human approval before proceeding${prompt}`);
      }
      lines.push(`- **${srcName} → ${tgtName}:** ${notes.join('. ')}.`);
    }
  }

  if (state.workflow.executionNotes.trim()) {
    lines.push('');
    lines.push('### Additional Execution Instructions');
    lines.push('');
    lines.push(resolveText(state.workflow.executionNotes.trim()));
  }

  if (state.workflow.inlineDefinitions) {
    const referencedExtras = collectReferencedDefinitions(state).filter(
      (def) => def.kind !== 'station',
    );
    if (referencedExtras.length > 0) {
      lines.push('');
      lines.push('## Inlined Agent, Skill & Workflow Definitions');
      lines.push('');
      for (const def of referencedExtras) {
        lines.push(`### ${def.name} (\`${relativeDefinitionPath(def, harness)}\`)`);
        lines.push('');
        lines.push(def.content.trim());
        lines.push('');
      }
    }
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

export function collectReferencedDefinitions(state: PipelineState): MarkdownDefinition[] {
  const usedIds = new Set<string>();

  for (const id of state.workflow.globalAgentIds) {
    usedIds.add(id);
  }
  for (const id of state.workflow.globalSkillIds) {
    usedIds.add(id);
  }
  for (const id of getWorkflowPolicyIds(state.workflow, state.definitions)) usedIds.add(id);

  for (const station of state.stations) {
    usedIds.add(station.definitionId);
    for (const id of station.agentIds) {
      usedIds.add(id);
    }
    for (const id of station.skillIds) {
      usedIds.add(id);
    }
  }

  return state.definitions.filter((def) => usedIds.has(def.id));
}

export function collectAssignedMcpServers(state: PipelineState): McpServerConfig[] {
  const assignedIds = new Set(state.workflow.mcpServerIds || []);
  return (state.mcpServers || []).filter((s) => assignedIds.has(s.id));
}

export interface ExportBundleOptions {
  includeUnusedLibrary?: boolean;
  includePipelineJson?: boolean;
  includeBothCopilotAndOpenCodeMcp?: boolean;
  harness?: ExportHarnessPreset;
  extraBinaryFiles?: BinaryFileAsset[];
  extraDefinitions?: MarkdownDefinition[];
  extraMcpServers?: McpServerConfig[];
}

export function buildWorkflowCommand(
  harness: Exclude<ExportHarnessPreset, 'generic'>,
  workflowId: string,
  markdownPath: string,
): ExportFileEntry {
  const commandDirectory = {
    opencode: '.opencode/commands',
    'claude-code': '.claude/commands',
    'github-copilot': '.github/commands',
  }[harness];
  const instructions = markdownPath === 'WORKFLOW.md'
    ? 'Read `WORKFLOW.md` from the project root and execute the workflow described there.'
    : `Read \`WORKFLOW.md\` and \`${markdownPath}\` from the project root. Execute the workflow described in \`${markdownPath}\`, using any applicable workspace-wide instructions and resources from \`WORKFLOW.md\`.`;
  const content = [
    '---',
    `description: "Run the ${workflowId} workflow"`,
    '---',
    '',
    instructions,
    'Follow its station instructions, transitions, approval gates, and execution and recovery protocol.',
    '',
    ...(harness === 'github-copilot'
      ? ["Use the user's request as the workflow request."]
      : ['Workflow request:', '$ARGUMENTS']),
    '',
  ].join('\n');
  return {
    path: `${commandDirectory}/${workflowId}.md`,
    content,
    category: 'workflow',
    sizeBytes: new TextEncoder().encode(content).length,
  };
}

export function buildExportManifest(
  state: PipelineState,
  options: ExportBundleOptions = {},
): ExportFileEntry[] {
  state = applyMandatoryWorkflowPolicies(state);
  const {
    includeUnusedLibrary = false,
    includePipelineJson = true,
    includeBothCopilotAndOpenCodeMcp = true,
    harness = 'generic',
  } = options;
  const entries: ExportFileEntry[] = [];
  const usedPaths = new Set<string>();

  const referencedFiles = includeUnusedLibrary
    ? state.binaryFiles || []
    : collectReferencedBinaryFiles(state);
  const binaryFilesToExport = [...new Map(
    [...referencedFiles, ...(options.extraBinaryFiles || [])].map((file) => [file.id, file]),
  ).values()];
  const binaryExportPaths = resolveBinaryExportPaths(binaryFilesToExport);

  usedPaths.add('WORKFLOW.md');

  const defsToExport = includeUnusedLibrary
    ? state.definitions
    : collectReferencedDefinitions(state);

  const sortedDefs = [...new Map([...(options.extraDefinitions || []), ...defsToExport].map((definition) => [definition.id, definition])).values()].sort((a, b) =>
    relativeDefinitionPath(a, harness).localeCompare(relativeDefinitionPath(b, harness)),
  );

  const allBinaryFileMap = new Map<string, BinaryFileAsset>(
    [...(state.binaryFiles || []), ...(options.extraBinaryFiles || [])].map((file) => [file.id, file]),
  );

  const resolvedPathByDefId = new Map<string, string>();
  const skillAttachmentPaths = new Map<
    string,
    Array<{ asset: BinaryFileAsset; exportPath: string; relativePath: string }>
  >();

  for (const def of sortedDefs) {
    const candidatePath = relativeDefinitionPath(def, harness);
    const targetPath = deduplicateExportPath(candidatePath, usedPaths);
    usedPaths.add(targetPath);
    resolvedPathByDefId.set(def.id, targetPath);

    const content = workflowPolicyExportContent(def);
    entries.push({
      path: targetPath,
      content,
      category: def.kind === 'workflow' ? 'workflow' : def.kind,
      sizeBytes: new TextEncoder().encode(content).length,
    });

    if (def.kind === 'skill') {
      const resolvedAttachments = resolveSkillAttachmentExportPaths(
        targetPath,
        getSkillAttachedFiles(def),
        allBinaryFileMap,
        usedPaths,
      );
      if (resolvedAttachments.length > 0) {
        skillAttachmentPaths.set(def.id, resolvedAttachments);
        for (const item of resolvedAttachments) {
          entries.push({
            path: item.exportPath,
            content: '',
            category: 'asset',
            sizeBytes: item.asset.sizeBytes,
            isBinary: true,
            binaryFileId: item.asset.id,
            mimeType: item.asset.mimeType,
            description: item.asset.description,
            storagePath: item.asset.storagePath,
            downloadUrl: item.asset.downloadUrl,
          });
        }
      }
    }
  }

  const workflowMd = generateWorkflowMarkdown(state, {
    harness,
    binaryExportPaths,
    definitionExportPaths: resolvedPathByDefId,
    skillAttachmentPaths,
  });
  entries.unshift({
    path: 'WORKFLOW.md',
    content: workflowMd,
    category: 'workflow',
    sizeBytes: new TextEncoder().encode(workflowMd).length,
  });

  if (harness !== 'generic') {
    const workflowId = slugify(state.workflow.slug || state.workflow.title.trim() || 'Untitled AI Pipeline');
    const command = buildWorkflowCommand(harness, workflowId, 'WORKFLOW.md');
    usedPaths.add(command.path);
    entries.push(command);
  }

  // Emit referenced (or all library) binary/reference files under files/<filename>
  const sortedBinaryFiles = [...binaryFilesToExport].sort((a, b) =>
    (binaryExportPaths.get(a.id) || a.filename).localeCompare(
      binaryExportPaths.get(b.id) || b.filename,
    ),
  );
  for (const asset of sortedBinaryFiles) {
    const candidatePath = binaryExportPaths.get(asset.id) || `files/${asset.filename}`;
    const targetPath = deduplicateExportPath(candidatePath, usedPaths);
    usedPaths.add(targetPath);
    binaryExportPaths.set(asset.id, targetPath);

    entries.push({
      path: targetPath,
      content: '',
      category: 'asset',
      sizeBytes: asset.sizeBytes,
      isBinary: true,
      binaryFileId: asset.id,
      mimeType: asset.mimeType,
      description: asset.description,
      storagePath: asset.storagePath,
      downloadUrl: asset.downloadUrl,
    });
  }

  // Emit local MCP configuration files (opencode.json, .vscode/mcp.json, .mcp.json)
  const assignedMcpServers = includeUnusedLibrary
    ? state.mcpServers || []
    : collectAssignedMcpServers(state);
  const seenMcpKeys = new Set(assignedMcpServers.map((server) => server.key.trim().toLowerCase()));
  const mcpServersToExport = [...assignedMcpServers, ...(options.extraMcpServers || []).filter((server) => {
    const key = server.key.trim().toLowerCase();
    if (seenMcpKeys.has(key)) return false;
    seenMcpKeys.add(key);
    return true;
  })];
  const mcpConfigFiles = buildMcpExportFiles(mcpServersToExport, harness, {
    includeBothCopilotAndOpenCode: includeBothCopilotAndOpenCodeMcp,
    openCodeNetworkPolicy: parseNetworkPolicy(state.workflow.networkPolicy),
  });
  for (const mcpFile of mcpConfigFiles) {
    if (!usedPaths.has(mcpFile.path)) {
      usedPaths.add(mcpFile.path);
      entries.push(mcpFile);
    }
  }

  if (includePipelineJson) {
    const snapshot = JSON.stringify(
      {
        schemaVersion: 1,
        targetHarness: harness,
        workflow: state.workflow,
        stations: state.stations,
        edges: state.edges,
        mcpServers: mcpServersToExport,
        binaryFiles: sortedBinaryFiles.map((asset) => ({
          id: asset.id,
          name: asset.name,
          filename: asset.filename,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          description: asset.description,
          path: binaryExportPaths.get(asset.id) || `files/${asset.filename}`,
        })),
        definitions: sortedDefs.map((d) => ({
          id: d.id,
          kind: d.kind,
          name: d.name,
          filename: d.filename,
          ...(d.kind === 'workflow' ? { mandatory: Boolean(d.mandatory) } : {}),
          ...(d.kind === 'skill' && getSkillAttachedFiles(d).length > 0
            ? { attachedFiles: getSkillAttachedFiles(d) }
            : {}),
          path: resolvedPathByDefId.get(d.id) || relativeDefinitionPath(d, harness),
        })),
      },
      null,
      2,
    ) + '\n';

    entries.push({
      path: 'pipeline.json',
      content: snapshot,
      category: 'config',
      sizeBytes: new TextEncoder().encode(snapshot).length,
    });
  }

  return entries;
}
