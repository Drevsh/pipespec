import type {
  BinaryFileAsset,
  ExportFileEntry,
  ExportHarnessPreset,
  MarkdownDefinition,
  McpServerConfig,
  WorkflowHarness,
  WorkflowNetworkPolicy,
} from '../types/pipeline.ts';
import {
  collectReferencedBinaryFiles,
  resolveBinaryExportPaths,
} from './binaryFiles.ts';
import {
  deduplicateExportPath,
  resolveDefinitionExportPath,
} from './harnessPresets.ts';
import { slugify } from './markdownParser.ts';
import { networkPolicyMarkdown, parseNetworkPolicy } from './networkPolicy.ts';
import {
  getSkillAttachedFiles,
  resolveSkillAttachmentExportPaths,
} from './skillAttachments.ts';
import { applyMandatoryWorkflowPolicies, workflowPolicyExportContent } from './workflowPolicies.ts';
import { buildMcpExportFiles, checkMcpServerHarnessCompatibility } from './mcpConfig.ts';
import {
  buildExportManifest,
  buildWorkflowCommand,
  buildWorkflowSkill,
  collectAssignedMcpServers,
  collectReferencedDefinitions,
  generateWorkflowMarkdown,
} from './workflowGenerator.ts';
import type { SavedWorkflowRecord } from './workspaceStore.ts';

export interface MultiWorkflowExportOptions {
  harness?: ExportHarnessPreset;
  includePipelineJson?: boolean;
  includeBothCopilotAndOpenCodeMcp?: boolean;
  includeUnusedLibrary?: boolean;
  collectionName?: string;
  collectionDescription?: string;
  extraDefinitions?: MarkdownDefinition[];
  extraMcpServers?: McpServerConfig[];
  extraBinaryFiles?: BinaryFileAsset[];
  /** Optional full binary file catalog so workspace-level skills can resolve their attached files even in 0-workflow workspaces. */
  allBinaryFiles?: BinaryFileAsset[];
  networkPolicy?: WorkflowNetworkPolicy;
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
  binaryFileCount: number;
  totalFiles: number;
  totalBytes: number;
}

export interface WorkflowHarnessMismatch {
  recordId: string;
  workflowId: string;
  title: string;
  workflowHarness: WorkflowHarness;
}

export interface McpHarnessWarning {
  serverId: string;
  key: string;
  name: string;
}

export interface MultiWorkflowExportResult {
  entries: ExportFileEntry[];
  workflows: MergedWorkflowEntryMeta[];
  mergedDefinitions: MarkdownDefinition[];
  mergedMcpServers: McpServerConfig[];
  mergedBinaryFiles: BinaryFileAsset[];
  summary: MergedBundleSummary;
  harnessMismatches: WorkflowHarnessMismatch[];
  mcpHarnessWarnings: McpHarnessWarning[];
}

/**
 * Returns the sets of agent, skill, file, and MCP server IDs already referenced
 * by the given workflows, so collection editors can highlight what is inherited.
 */
export function collectWorkflowReferencedIds(records: SavedWorkflowRecord[]): {
  skillIds: Set<string>;
  agentIds: Set<string>;
  mcpServerIds: Set<string>;
  fileIds: Set<string>;
} {
  const skillIds = new Set<string>();
  const agentIds = new Set<string>();
  const mcpServerIds = new Set<string>();
  const fileIds = new Set<string>();

  for (const rec of records) {
    for (const def of collectReferencedDefinitions(rec.state)) {
      if (def.kind === 'skill') {
        skillIds.add(def.id);
      } else if (def.kind === 'agent') {
        agentIds.add(def.id);
      }
    }
    for (const srv of collectAssignedMcpServers(rec.state)) {
      mcpServerIds.add(srv.id);
    }
    for (const file of collectReferencedBinaryFiles(rec.state)) fileIds.add(file.id);
  }

  return { skillIds, agentIds, mcpServerIds, fileIds };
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
    const base = slugify(records.length === 1
      ? rec.state.workflow.slug || rec.state.workflow.title.trim() || 'Untitled AI Pipeline'
      : rec.state.workflow.slug || rec.state.workflow.title || rec.id || `workflow-${idx + 1}`);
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
  extraDefinitions: MarkdownDefinition[] = [],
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
  for (const extra of extraDefinitions) {
    if (!byId.has(extra.id)) {
      byId.set(extra.id, extra);
    }
  }
  return Array.from(byId.values());
}

function mergeMcpServersFromRecords(
  records: SavedWorkflowRecord[],
  includeUnusedLibrary: boolean,
  extraMcpServers: McpServerConfig[] = [],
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
  for (const server of extraMcpServers) {
    const normalizedKey = server.key.trim().toLowerCase();
    if (!byId.has(server.id) && !seenKeys.has(normalizedKey)) {
      byId.set(server.id, server);
      seenKeys.add(normalizedKey);
    }
  }
  return Array.from(byId.values());
}

function mergeBinaryFilesFromRecords(
  records: SavedWorkflowRecord[],
  includeUnusedLibrary: boolean,
  extraFiles: BinaryFileAsset[] = [],
): BinaryFileAsset[] {
  const byId = new Map<string, BinaryFileAsset>();
  for (const rec of records) {
    const assets = includeUnusedLibrary
      ? rec.state.binaryFiles || []
      : collectReferencedBinaryFiles(rec.state);
    for (const asset of assets) {
      if (!byId.has(asset.id)) {
        byId.set(asset.id, asset);
      }
    }
  }
  for (const asset of extraFiles) {
    if (!byId.has(asset.id)) byId.set(asset.id, asset);
  }
  return Array.from(byId.values());
}

function computeMcpHarnessWarnings(
  servers: McpServerConfig[],
  harness: ExportHarnessPreset,
): McpHarnessWarning[] {
  if (harness === 'generic') return [];
  const target: WorkflowHarness = harness === 'opencode' ? 'opencode' : 'github-claude';
  const warnings: McpHarnessWarning[] = [];
  for (const srv of servers) {
    if (!checkMcpServerHarnessCompatibility(srv, target).supported) {
      warnings.push({ serverId: srv.id, key: srv.key, name: srv.name });
    }
  }
  return warnings;
}

function escapeYamlString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n+/g, ' ').trim();
}

function workspaceResourceMarkdown(entries: ExportFileEntry[], servers: McpServerConfig[], definitions: MarkdownDefinition[]): string {
  const files = entries.filter((entry) => entry.isBinary);
  if (files.length === 0 && servers.length === 0 && definitions.length === 0) return '';
  return [
    '',
    '## Workspace Resources',
    '',
    'These resources are explicitly assigned as global workspace configuration. Workflow-specific resources remain in their workflows and are not workspace assignments. Use global resources when relevant; their inclusion does not rewrite workflow or station assignments.',
    ...files.map((entry) => `- File: \`${entry.path}\`${entry.description ? ` — ${entry.description}` : ''}`),
    ...servers.map((server) => `- MCP configuration: **${server.name}** (\`${server.key}\`)`),
    ...definitions.map((definition) => `- ${definition.kind === 'agent' ? 'Agent' : 'Skill'}: **${definition.name}**`),
    '',
  ].join('\n');
}

function buildMultiWorkflowIndexMarkdown(
  workflows: MergedWorkflowEntryMeta[],
  harness: ExportHarnessPreset,
  collectionMeta?: { name?: string; description?: string },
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

  const trimmedCollectionName = collectionMeta?.name?.trim();
  const trimmedCollectionDesc = collectionMeta?.description?.trim();
  const indexTitle = trimmedCollectionName || 'Workflows';
  const frontmatterName = trimmedCollectionName || 'Available Workflows';

  const lines: string[] = [
    '---',
    `name: "${escapeYamlString(frontmatterName)}"`,
    ...(trimmedCollectionDesc
      ? [`description: "${escapeYamlString(trimmedCollectionDesc)}"`]
      : []),
    'type: workflow-index',
    `workflow_count: ${workflows.length}`,
    `target_harness: ${harness}`,
    'workflows:',
    ...workflowFrontmatterLines,
    '---',
    '',
    `# ${indexTitle}`,
    '',
    ...(trimmedCollectionDesc ? [trimmedCollectionDesc, ''] : []),
    workflows.length > 0
      ? 'Select the workflow below that best matches the task and follow its specification file.'
      : 'This workspace contains shared resources but no workflows. Resources are available for use; their inclusion does not assign them to an agent or station.',
    '',
    '## Execution & Recovery',
    '',
    'Execute the selected workflow’s stations according to its Agent Execution Protocol, transition conditions, and approval gates. Optional stations may be skipped only when not applicable, with a recorded reason and verified downstream inputs.',
    'Maintain the selected workflow’s `.pipespec/runs/<workflow-id>.json` checkpoint at the workspace root before each station starts and after every status change. Keep checkpoints separate for different workflows and follow the selected specification’s recovery instructions after an interruption.',
    'If a station fails, record the failure, pause dependent work, and use only configured failure branches or bounded retries. Request human approval when remediation requires authorization or no permitted recovery remains.',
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
 * All referenced stations, agents, skills, workflow policies, MCP servers,
 * and optional collection-level extra skills/MCP servers are merged and deduplicated cleanly.
 */
export function buildMultiWorkflowExportManifest(
  records: SavedWorkflowRecord[],
  options: MultiWorkflowExportOptions = {},
): MultiWorkflowExportResult {
  records = records.map((record) => ({ ...record, state: applyMandatoryWorkflowPolicies(record.state) }));
  const {
    harness = 'generic',
    includePipelineJson = true,
    includeBothCopilotAndOpenCodeMcp = true,
    includeUnusedLibrary = false,
    collectionName,
    collectionDescription,
    extraDefinitions = [],
    extraMcpServers = [],
    extraBinaryFiles = [],
    allBinaryFiles = [],
  } = options;
  const extraSkillIds = extraDefinitions.filter((definition) => definition.kind === 'skill').map((definition) => definition.id);
  const extraAgentIds = extraDefinitions.filter((definition) => definition.kind === 'agent').map((definition) => definition.id);
  const globalFileIds = new Set(extraBinaryFiles.map((file) => file.id));

  if (records.length === 0 && !collectionName && extraDefinitions.length === 0 && extraMcpServers.length === 0 && extraBinaryFiles.length === 0) {
    return {
      entries: [],
      workflows: [],
      mergedDefinitions: [],
      mergedMcpServers: [],
      mergedBinaryFiles: [],
      summary: {
        workflowCount: 0,
        stationCount: 0,
        agentCount: 0,
        skillCount: 0,
        policyCount: 0,
        mcpServerCount: 0,
        binaryFileCount: 0,
        totalFiles: 0,
        totalBytes: 0,
      },
      harnessMismatches: [],
      mcpHarnessWarnings: [],
    };
  }

  const uniqueSlugs = resolveUniqueWorkflowSlugs(records);
  const mergedDefinitions = mergeDefinitionsFromRecords(
    records,
    includeUnusedLibrary,
    extraDefinitions,
  );
  const mergedMcpServers = mergeMcpServersFromRecords(
    records,
    includeUnusedLibrary,
    extraMcpServers,
  );
  const mergedBinaryFiles = mergeBinaryFilesFromRecords(records, includeUnusedLibrary, extraBinaryFiles);
  const mcpHarnessWarnings = computeMcpHarnessWarnings(mergedMcpServers, harness);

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

  // Single-workflow fast path produces the canonical WORKFLOW.md bundle,
  // merging any collection-level extra skills or MCP servers cleanly.
  if (records.length === 1) {
    const rec = records[0];
    const singleStateWithAllFiles =
      allBinaryFiles.length > 0
        ? {
            ...rec.state,
            binaryFiles: [
              ...new Map(
                [...(rec.state.binaryFiles || []), ...allBinaryFiles].map((f) => [f.id, f]),
              ).values(),
            ],
          }
        : rec.state;
    const entries = buildExportManifest(singleStateWithAllFiles, {
      harness,
      includePipelineJson,
      includeBothCopilotAndOpenCodeMcp,
      includeUnusedLibrary,
      extraBinaryFiles,
      extraDefinitions,
      extraMcpServers,
    });
    if (collectionName) {
      const root = entries.find((entry) => entry.path === 'WORKFLOW.md')!;
      root.content += workspaceResourceMarkdown(entries.filter((entry) => entry.binaryFileId && globalFileIds.has(entry.binaryFileId)), extraMcpServers, extraDefinitions);
      root.sizeBytes = byteLength(root.content);
      const snapshot = entries.find((entry) => entry.path === 'pipeline.json');
      if (snapshot) {
        snapshot.content = JSON.stringify({
          ...JSON.parse(snapshot.content),
          workspace: {
            name: collectionName,
            description: collectionDescription || '',
            ...(extraBinaryFiles.length > 0 ? { fileIds: [...new Set(extraBinaryFiles.map((asset) => asset.id))] } : {}),
            extraMcpServerIds: extraMcpServers.map((server) => server.id),
            extraSkillIds,
            ...(extraAgentIds.length > 0
              ? { extraAgentIds }
              : {}),
          },
        }, null, 2) + '\n';
        snapshot.sizeBytes = byteLength(snapshot.content);
      }
    }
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
      mergedBinaryFiles,
      summary: {
        workflowCount: 1,
        stationCount: mergedDefinitions.filter((d) => d.kind === 'station').length,
        agentCount: mergedDefinitions.filter((d) => d.kind === 'agent').length,
        skillCount: mergedDefinitions.filter((d) => d.kind === 'skill').length +
          (harness === 'github-copilot' ? 1 : 0),
        policyCount: mergedDefinitions.filter((d) => d.kind === 'workflow').length,
        mcpServerCount: mergedMcpServers.length,
        binaryFileCount: mergedBinaryFiles.length,
        totalFiles: entries.length,
        totalBytes,
      },
      harnessMismatches,
      mcpHarnessWarnings,
    };
  }

  // Multi-workflow merged bundle
  const entries: ExportFileEntry[] = [];
  const usedPaths = new Set<string>(['WORKFLOW.md']);
  const workflowMetas: MergedWorkflowEntryMeta[] = [];
  const workflowEntries: ExportFileEntry[] = [];
  const binaryExportPaths = resolveBinaryExportPaths(mergedBinaryFiles);

  records.forEach((rec, idx) => {
    const workflowId = uniqueSlugs[idx];
    const candidatePath = `workflows/${workflowId}.md`;
    const markdownPath = deduplicateExportPath(candidatePath, usedPaths);
    usedPaths.add(markdownPath);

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
  });

  // Sort & emit deduplicated shared definitions (stations, agents, skills, workflow policies)
  const sortedDefs = [...mergedDefinitions].sort((a, b) =>
    resolveDefinitionExportPath(a, harness).localeCompare(resolveDefinitionExportPath(b, harness)),
  );
  const allBinaryFileMap = new Map<string, BinaryFileAsset>();
  for (const rec of records) {
    for (const file of rec.state.binaryFiles || []) allBinaryFileMap.set(file.id, file);
  }
  for (const file of [...mergedBinaryFiles, ...extraBinaryFiles, ...allBinaryFiles]) {
    allBinaryFileMap.set(file.id, file);
  }

  const resolvedPathByDefId = new Map<string, string>();
  const skillAttachmentPaths = new Map<
    string,
    Array<{ asset: BinaryFileAsset; exportPath: string; relativePath: string }>
  >();
  const definitionEntries: ExportFileEntry[] = [];

  for (const def of sortedDefs) {
    const candidatePath = resolveDefinitionExportPath(def, harness);
    const targetPath = deduplicateExportPath(candidatePath, usedPaths);
    usedPaths.add(targetPath);
    resolvedPathByDefId.set(def.id, targetPath);

    const content = workflowPolicyExportContent(def);
    definitionEntries.push({
      path: targetPath,
      content,
      category: def.kind === 'workflow' ? 'workflow' : def.kind,
      sizeBytes: byteLength(content),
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
          definitionEntries.push({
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

  records.forEach((record, index) => {
    const state = { ...record.state, workflow: { ...record.state.workflow, slug: uniqueSlugs[index] } };
    const content = generateWorkflowMarkdown(state, {
      harness,
      binaryExportPaths,
      definitionExportPaths: resolvedPathByDefId,
      skillAttachmentPaths,
    });
    workflowEntries.push({
      path: workflowMetas[index].markdownPath,
      content,
      category: 'workflow',
      sizeBytes: byteLength(content),
    });
  });

  // Sort & emit deduplicated binary/reference files under files/
  const sortedBinaryFiles = [...mergedBinaryFiles].sort((a, b) =>
    (binaryExportPaths.get(a.id) || a.filename).localeCompare(
      binaryExportPaths.get(b.id) || b.filename,
    ),
  );
  const binaryEntries: ExportFileEntry[] = [];
  for (const asset of sortedBinaryFiles) {
    const candidatePath = binaryExportPaths.get(asset.id) || `files/${asset.filename}`;
    const targetPath = deduplicateExportPath(candidatePath, usedPaths);
    usedPaths.add(targetPath);
    binaryExportPaths.set(asset.id, targetPath);

    binaryEntries.push({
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

  // Emit root WORKFLOW.md index first, then individual workflow specs, then merged definitions & files
  let indexMd = buildMultiWorkflowIndexMarkdown(workflowMetas, harness, {
    name: collectionName,
    description: collectionDescription,
  });
  const firstNetworkPolicy = records[0]?.state.workflow.networkPolicy ?? (records.length === 0 ? options.networkPolicy : undefined);
  if (
    firstNetworkPolicy?.enabled &&
    records.every((record) => JSON.stringify(record.state.workflow.networkPolicy) === JSON.stringify(firstNetworkPolicy))
  ) {
    indexMd += `\n${networkPolicyMarkdown(firstNetworkPolicy).join('\n')}`;
  } else if (records.some((record) => record.state.workflow.networkPolicy?.enabled)) {
    indexMd += '\nBefore any network access, select a workflow and follow its network policy. Policies are specific to each workflow; do not combine their allowlists.\n';
  }
  if (collectionName || extraBinaryFiles.length > 0) {
    indexMd += workspaceResourceMarkdown(binaryEntries.filter((entry) => entry.binaryFileId && globalFileIds.has(entry.binaryFileId)), extraMcpServers, extraDefinitions);
  }
  entries.push({
    path: 'WORKFLOW.md',
    content: indexMd,
    category: 'workflow',
    sizeBytes: byteLength(indexMd),
  });
  entries.push(...workflowEntries);
  if (harness !== 'generic') {
    for (const workflow of workflowMetas) {
      const launcher = harness === 'github-copilot'
        ? buildWorkflowSkill(workflow.workflowId, workflow.markdownPath, usedPaths)
        : buildWorkflowCommand(harness, workflow.workflowId, workflow.markdownPath);
      usedPaths.add(launcher.path);
      entries.push(launcher);
    }
  }
  entries.push(...definitionEntries);
  entries.push(...binaryEntries);

  // Emit merged local MCP configs (opencode.json, .vscode/mcp.json, .mcp.json)
  const networkPolicies = records.length > 0
    ? records.map((record) => parseNetworkPolicy(record.state.workflow.networkPolicy))
    : [parseNetworkPolicy(options.networkPolicy)];
  const enabledNetworkPolicies = networkPolicies.filter((policy) => policy?.enabled);
  const sharedNetworkPolicy = enabledNetworkPolicies.length === 0
    ? undefined
    : networkPolicies.every((policy) => JSON.stringify(policy) === JSON.stringify(networkPolicies[0]))
      ? enabledNetworkPolicies[0]
      : { enabled: true, destinations: [] };
  const mcpConfigFiles = buildMcpExportFiles(mergedMcpServers, harness, {
    includeBothCopilotAndOpenCode: includeBothCopilotAndOpenCodeMcp,
    openCodeNetworkPolicy: sharedNetworkPolicy,
  });
  for (const mcpFile of mcpConfigFiles) {
    if (!usedPaths.has(mcpFile.path)) {
      usedPaths.add(mcpFile.path);
      entries.push(mcpFile);
    }
  }

  if (includePipelineJson) {
    const trimmedCollectionName = collectionName?.trim();
    const trimmedCollectionDesc = collectionDescription?.trim();
    const snapshot =
      JSON.stringify(
        {
          format: 'pipespec-multi-workflow-bundle',
          schemaVersion: 2,
          targetHarness: harness,
          ...(trimmedCollectionName
            ? {
                collection: {
                  name: trimmedCollectionName,
                  ...(trimmedCollectionDesc ? { description: trimmedCollectionDesc } : {}),
                  ...(extraSkillIds.length > 0
                    ? { extraSkillIds }
                    : {}),
                  ...(extraAgentIds.length > 0
                    ? { extraAgentIds }
                    : {}),
                  ...(extraMcpServers.length > 0
                    ? { extraMcpServerIds: extraMcpServers.map((s) => s.id) }
                    : {}),
                  ...(extraBinaryFiles.length > 0 ? { fileIds: [...new Set(extraBinaryFiles.map((asset) => asset.id))] } : {}),
                },
                workspace: {
                  name: trimmedCollectionName,
                  description: trimmedCollectionDesc || '',
                  fileIds: [...new Set(extraBinaryFiles.map((asset) => asset.id))],
                  extraMcpServerIds: extraMcpServers.map((server) => server.id),
                  extraSkillIds,
                  ...(extraAgentIds.length > 0
                    ? { extraAgentIds }
                    : {}),
                },
              }
            : {}),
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
            canvasAnnotations: rec.state.canvasAnnotations,
          })),
          mcpServers: mergedMcpServers,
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
            ...(d.kind === 'workflow' ? { mandatory: d.mandatory === true } : {}),
            ...(d.kind === 'skill' && getSkillAttachedFiles(d).length > 0
              ? { attachedFiles: getSkillAttachedFiles(d) }
              : {}),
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
    mergedBinaryFiles: sortedBinaryFiles,
    summary: {
      workflowCount: records.length,
      stationCount: sortedDefs.filter((d) => d.kind === 'station').length,
      agentCount: sortedDefs.filter((d) => d.kind === 'agent').length,
      skillCount: sortedDefs.filter((d) => d.kind === 'skill').length +
        (harness === 'github-copilot' ? workflowMetas.length : 0),
      policyCount: sortedDefs.filter((d) => d.kind === 'workflow').length,
      mcpServerCount: mergedMcpServers.length,
      binaryFileCount: sortedBinaryFiles.length,
      totalFiles: entries.length,
      totalBytes,
    },
    harnessMismatches,
    mcpHarnessWarnings,
  };
}
