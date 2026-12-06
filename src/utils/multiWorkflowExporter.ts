import type {
  ExportFileEntry,
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowHarness,
} from '../types/pipeline';
import {
  deduplicateExportPath,
  resolveDefinitionExportPath,
} from './harnessPresets';
import { slugify } from './markdownParser';
import { buildMcpExportFiles } from './mcpConfig';
import {
  buildExportManifest,
  collectAssignedMcpServers,
  collectReferencedDefinitions,
  generateWorkflowMarkdown,
} from './workflowGenerator';
import type { SavedWorkflowRecord } from './workspaceStore';

export interface MultiWorkflowExportOptions {
  harness?: ExportHarnessPreset;
  includePipelineJson?: boolean;
  includeBothCopilotAndOpenCodeMcp?: boolean;
  includeUnusedLibrary?: boolean;
}

export interface MergedWorkflowEntryMeta {
  recordId: string;
  workflowId: string;
  title: string;
  description: string;
  targetHarness: WorkflowHarness;
  stationCount: number;
  edgeCount: number;
  markdownPath: string;
}

export interface MergedBundleSummary {
  workflowCount: number;
  stationCount: number;
  agentCount: number;
  skillCount: number;
  policyCount: number;
  mcpServerCount: number;
  totalFiles: number;
  totalBytes: number;
}

export interface WorkflowHarnessMismatch {
  recordId: string;
  workflowId: string;
  title: string;
  workflowHarness: WorkflowHarness;
}

export interface MultiWorkflowExportResult {
  entries: ExportFileEntry[];
  workflows: MergedWorkflowEntryMeta[];
  mergedDefinitions: MarkdownDefinition[];
  mergedMcpServers: McpServerConfig[];
  summary: MergedBundleSummary;
  harnessMismatches: WorkflowHarnessMismatch[];
}

function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

function isWorkflowHarnessCompatibleWithExport(
  workflowHarness: WorkflowHarness,
  exportHarness: ExportHarnessPreset,
): boolean {
  if (exportHarness === 'generic') return true;
  if (exportHarness === 'opencode') return workflowHarness === 'opencode';
  return workflowHarness === 'github-claude';
}

export function resolveRecommendedExportHarness(
  records: SavedWorkflowRecord[],
): ExportHarnessPreset {
  if (records.length === 0) return 'opencode';
  const harnesses = new Set(
    records.map((r) => r.state.workflow.targetHarness || 'opencode'),
  );
  if (harnesses.size === 1) {
    const only = Array.from(harnesses)[0];
    return only === 'github-claude' ? 'github-copilot' : 'opencode';
  }
  return 'generic';
}

function resolveUniqueWorkflowSlugs(records: SavedWorkflowRecord[]): string[] {
  const used = new Set<string>();
  return records.map((rec, idx) => {
    const base = slugify(
      rec.state.workflow.slug || rec.state.workflow.title || rec.id || `workflow-${idx + 1}`,
    );
    let candidate = base;
    let suffix = 2;
    while (used.has(candidate)) {
      candidate = `${base}-${suffix}`;
      suffix += 1;
    }
    used.add(candidate);
    return candidate;
  });
}

function mergeDefinitionsFromRecords(
  records: SavedWorkflowRecord[],
  includeUnusedLibrary: boolean,
): MarkdownDefinition[] {
  const byId = new Map<string, MarkdownDefinition>();
  for (const rec of records) {
    const defs = includeUnusedLibrary
      ? rec.state.definitions
      : collectReferencedDefinitions(rec.state);
    for (const def of defs) {
      if (!byId.has(def.id)) {
        byId.set(def.id, def);
      }
    }
  }
  return Array.from(byId.values());
}

function mergeMcpServersFromRecords(
  records: SavedWorkflowRecord[],
  includeUnusedLibrary: boolean,
): McpServerConfig[] {
  const byId = new Map<string, McpServerConfig>();
  const seenKeys = new Set<string>();
  for (const rec of records) {
    const servers = includeUnusedLibrary
      ? rec.state.mcpServers || []
      : collectAssignedMcpServers(rec.state);
    for (const server of servers) {
      const normalizedKey = server.key.trim().toLowerCase();
      if (!byId.has(server.id) && !seenKeys.has(normalizedKey)) {
        byId.set(server.id, server);
        seenKeys.add(normalizedKey);
      }
    }
  }
  return Array.from(byId.values());
}

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n+/g, ' ').trim();
}

function buildMultiWorkflowIndexMarkdown(
  workflows: MergedWorkflowEntryMeta[],
  harness: ExportHarnessPreset,
): string {
  const workflowFrontmatterLines: string[] = [];
  for (const wf of workflows) {
    workflowFrontmatterLines.push(`  - id: ${wf.workflowId}`);
    workflowFrontmatterLines.push(`    name: "${escapeYamlString(wf.title)}"`);
    workflowFrontmatterLines.push(`    path: ${wf.markdownPath}`);
    if (wf.description) {
      workflowFrontmatterLines.push(`    description: "${escapeYamlString(wf.description)}"`);
    }
  }

  const lines: string[] = [
    '---',
    'name: "Available Workflows"',
    'type: workflow-index',
    `workflow_count: ${workflows.length}`,
    `target_harness: ${harness}`,
    'workflows:',
    ...workflowFrontmatterLines,
    '---',
    '',
    '# Workflows',
    '',
    'Select the workflow below that best matches the task and follow its specification file.',
    '',
    '## Available Workflows',
    '',
  ];

  for (const wf of workflows) {
    lines.push(`- **${wf.title}** (\`${wf.workflowId}\`) — \`${wf.markdownPath}\``);
    if (wf.description) {
      lines.push(`  ${wf.description.replace(/\r?\n+/g, ' ')}`);
    }
    lines.push('');
  }

  return `${lines.join('\n').trimEnd()}\n`;
}

/**
 * Builds a single merged export manifest from one or more saved workflows.
 * All referenced stations, agents, skills, workflow policies, and MCP servers
 * are merged and deduplicated cleanly across all selected workflows.
 */
export function buildMultiWorkflowExportManifest(
  records: SavedWorkflowRecord[],
  options: MultiWorkflowExportOptions = {},
): MultiWorkflowExportResult {
  const {
    harness = 'generic',
    includePipelineJson = true,
    includeBothCopilotAndOpenCodeMcp = true,
    includeUnusedLibrary = false,
  } = options;

  if (records.length === 0) {
    return {
      entries: [],
      workflows: [],
      mergedDefinitions: [],
      mergedMcpServers: [],
      summary: {
        workflowCount: 0,
        stationCount: 0,
        agentCount: 0,
        skillCount: 0,
        policyCount: 0,
        mcpServerCount: 0,
        totalFiles: 0,
        totalBytes: 0,
      },
      harnessMismatches: [],
    };
  }

  const uniqueSlugs = resolveUniqueWorkflowSlugs(records);
  const mergedDefinitions = mergeDefinitionsFromRecords(records, includeUnusedLibrary);
  const mergedMcpServers = mergeMcpServersFromRecords(records, includeUnusedLibrary);

  const harnessMismatches: WorkflowHarnessMismatch[] = [];
  records.forEach((rec, idx) => {
    const wfHarness = rec.state.workflow.targetHarness || 'opencode';
    if (!isWorkflowHarnessCompatibleWithExport(wfHarness, harness)) {
      harnessMismatches.push({
        recordId: rec.id,
        workflowId: uniqueSlugs[idx],
        title: rec.state.workflow.title || 'Untitled AI Pipeline',
        workflowHarness: wfHarness,
      });
    }
  });

  // Single-workflow fast path produces the exact canonical single-workflow bundle
  if (records.length === 1) {
    const rec = records[0];
    const entries = buildExportManifest(rec.state, {
      harness,
      includePipelineJson,
      includeBothCopilotAndOpenCodeMcp,
      includeUnusedLibrary,
    });
    const wfMeta: MergedWorkflowEntryMeta = {
      recordId: rec.id,
      workflowId: uniqueSlugs[0],
      title: rec.state.workflow.title || 'Untitled AI Pipeline',
      description: (rec.state.workflow.description || '').trim(),
      targetHarness: rec.state.workflow.targetHarness || 'opencode',
      stationCount: rec.state.stations.length,
      edgeCount: rec.state.edges.length,
      markdownPath: 'WORKFLOW.md',
    };
    const totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);
    return {
      entries,
      workflows: [wfMeta],
      mergedDefinitions,
      mergedMcpServers,
      summary: {
        workflowCount: 1,
        stationCount: mergedDefinitions.filter((d) => d.kind === 'station').length,
        agentCount: mergedDefinitions.filter((d) => d.kind === 'agent').length,
        skillCount: mergedDefinitions.filter((d) => d.kind === 'skill').length,
        policyCount: mergedDefinitions.filter((d) => d.kind === 'workflow').length,
        mcpServerCount: mergedMcpServers.length,
        totalFiles: entries.length,
        totalBytes,
      },
      harnessMismatches,
    };
  }

  // Multi-workflow merged bundle
  const entries: ExportFileEntry[] = [];
  const usedPaths = new Set<string>(['WORKFLOW.md']);
  const workflowMetas: MergedWorkflowEntryMeta[] = [];
  const workflowEntries: ExportFileEntry[] = [];

  records.forEach((rec, idx) => {
    const workflowId = uniqueSlugs[idx];
    const candidatePath = `workflows/${workflowId}.md`;
    const markdownPath = deduplicateExportPath(candidatePath, usedPaths);
    usedPaths.add(markdownPath);

    const stateWithEffectiveSlug = {
      ...rec.state,
      workflow: {
        ...rec.state.workflow,
        slug: workflowId,
      },
    };
    const content = generateWorkflowMarkdown(stateWithEffectiveSlug, { harness });

    workflowMetas.push({
      recordId: rec.id,
      workflowId,
      title: rec.state.workflow.title || 'Untitled AI Pipeline',
      description: (rec.state.workflow.description || '').trim(),
      targetHarness: rec.state.workflow.targetHarness || 'opencode',
      stationCount: rec.state.stations.length,
      edgeCount: rec.state.edges.length,
      markdownPath,
    });

    workflowEntries.push({
      path: markdownPath,
      content,
      category: 'workflow',
      sizeBytes: byteLength(content),
    });
  });

  // Sort & emit deduplicated shared definitions (stations, agents, skills, workflow policies)
  const sortedDefs = [...mergedDefinitions].sort((a, b) =>
    resolveDefinitionExportPath(a, harness).localeCompare(resolveDefinitionExportPath(b, harness)),
  );
  const resolvedPathByDefId = new Map<string, string>();
  const definitionEntries: ExportFileEntry[] = [];

  for (const def of sortedDefs) {
    const candidatePath = resolveDefinitionExportPath(def, harness);
    const targetPath = deduplicateExportPath(candidatePath, usedPaths);
    usedPaths.add(targetPath);
    resolvedPathByDefId.set(def.id, targetPath);

    definitionEntries.push({
      path: targetPath,
      content: def.content,
      category: def.kind === 'workflow' ? 'workflow' : def.kind,
      sizeBytes: byteLength(def.content),
    });
  }

  // Emit root WORKFLOW.md index first, then individual workflow specs, then merged definitions
  const indexMd = buildMultiWorkflowIndexMarkdown(workflowMetas, harness);
  entries.push({
    path: 'WORKFLOW.md',
    content: indexMd,
    category: 'workflow',
    sizeBytes: byteLength(indexMd),
  });
  entries.push(...workflowEntries);
  entries.push(...definitionEntries);

  // Emit merged local MCP configs (opencode.json, .vscode/mcp.json, .mcp.json)
  const mcpConfigFiles = buildMcpExportFiles(mergedMcpServers, harness, {
    includeBothCopilotAndOpenCode: includeBothCopilotAndOpenCodeMcp,
  });
  for (const mcpFile of mcpConfigFiles) {
    if (!usedPaths.has(mcpFile.path)) {
      usedPaths.add(mcpFile.path);
      entries.push(mcpFile);
    }
  }

  if (includePipelineJson) {
    const snapshot =
      JSON.stringify(
        {
          format: 'pipespec-multi-workflow-bundle',
          schemaVersion: 2,
          targetHarness: harness,
          workflows: records.map((rec, idx) => ({
            id: rec.id,
            slug: uniqueSlugs[idx],
            markdownPath: workflowMetas[idx].markdownPath,
            workflow: {
              ...rec.state.workflow,
              slug: uniqueSlugs[idx],
            },
            stations: rec.state.stations,
            edges: rec.state.edges,
          })),
          mcpServers: mergedMcpServers,
          definitions: sortedDefs.map((d) => ({
            id: d.id,
            kind: d.kind,
            name: d.name,
            filename: d.filename,
            path: resolvedPathByDefId.get(d.id) || resolveDefinitionExportPath(d, harness),
          })),
        },
        null,
        2,
      ) + '\n';

    entries.push({
      path: 'pipelines.json',
      content: snapshot,
      category: 'config',
      sizeBytes: byteLength(snapshot),
    });
  }

  const totalBytes = entries.reduce((sum, e) => sum + e.sizeBytes, 0);

  return {
    entries,
    workflows: workflowMetas,
    mergedDefinitions: sortedDefs,
    mergedMcpServers,
    summary: {
      workflowCount: records.length,
      stationCount: sortedDefs.filter((d) => d.kind === 'station').length,
      agentCount: sortedDefs.filter((d) => d.kind === 'agent').length,
      skillCount: sortedDefs.filter((d) => d.kind === 'skill').length,
      policyCount: sortedDefs.filter((d) => d.kind === 'workflow').length,
      mcpServerCount: mergedMcpServers.length,
      totalFiles: entries.length,
      totalBytes,
    },
    harnessMismatches,
  };
}
