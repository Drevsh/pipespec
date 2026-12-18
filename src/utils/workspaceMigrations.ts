import { STARTER_DEFINITIONS } from '../data/starterLibrary.ts';
import type {
  BinaryFileAsset,
  CanvasAnnotations,
  CanvasStation,
  MarkdownDefinition,
  McpServerConfig,
  PipelineEdge,
  PipelineState,
  WorkflowConfig,
  WorkflowHarness,
} from '../types/pipeline.ts';
import { validateDefinitionFrontmatter } from './frontmatterValidator.ts';
import { extractTagsFromMeta, normalizeTags, parseFrontmatter } from './markdownParser.ts';
import { mergeMcpServers, normalizeMcpServer, STARTER_MCP_SERVERS } from './mcpConfig.ts';
import { parseNetworkPolicy } from './networkPolicy.ts';
import { sanitizeSkillAttachedFiles } from './skillAttachments.ts';
import { normalizeCanvasAnnotations } from './canvasAnnotations.ts';
import { getWorkflowPolicyIds } from './workflowPolicies.ts';
import type { SavedWorkflowRecord, WorkspaceCollection } from './workspaceStore.ts';

export const CURRENT_WORKSPACE_SCHEMA_VERSION = 2 as const;

export function normalizeDefinitionsList(
  definitions: MarkdownDefinition[],
): MarkdownDefinition[] {
  const starterMap = new Map(STARTER_DEFINITIONS.map((d) => [d.id, d]));
  const seenIds = new Set<string>();
  const result: MarkdownDefinition[] = [];

  for (const def of definitions) {
    if (!def || typeof def.id !== 'string' || seenIds.has(def.id)) continue;
    seenIds.add(def.id);

    const starter = starterMap.get(def.id);

    // Migrate legacy cached demo skills/agents to valid OpenCode / GitHub frontmatter
    if (starter && (def.kind === 'skill' || def.kind === 'agent')) {
      const report = validateDefinitionFrontmatter(def.kind, def.content || '');
      const isLegacyStarter =
        (!report.opencode.valid && !report.githubClaude.valid) ||
        (def.content || '').includes('\ntype: agent\n') ||
        (def.content || '').includes('\ntype: skill\n') ||
        (def.kind === 'agent' &&
          def.name === starter.name &&
          !(def.content || '').includes('mode:') &&
          !(def.content || '').includes('permissionMode:')) ||
        (def.kind === 'skill' &&
          def.name === starter.name &&
          !(def.content || '').includes('license:') &&
          !(def.content || '').includes('compatibility:'));

      if (isLegacyStarter) {
        result.push({
          ...def,
          content: starter.content,
          description: starter.description,
          tags: [...starter.tags],
        });
        continue;
      }
    }

    const cleanAttachments =
      def.kind === 'skill' ? sanitizeSkillAttachedFiles(def.attachedFiles) : [];
    const attachmentPatch =
      cleanAttachments.length > 0 ? { attachedFiles: cleanAttachments } : { attachedFiles: undefined };

    if (Array.isArray(def.tags) && def.tags.length > 0) {
      result.push({ ...def, ...attachmentPatch, tags: normalizeTags(def.tags) });
      continue;
    }

    const fromFm = extractTagsFromMeta(parseFrontmatter(def.content || '').meta);
    if (fromFm.length > 0) {
      result.push({ ...def, ...attachmentPatch, tags: fromFm });
      continue;
    }

    result.push({ ...def, ...attachmentPatch, tags: starter ? [...starter.tags] : [] });
  }

  return result;
}

export function mergeSharedDefinitions(
  base: MarkdownDefinition[],
  incoming: MarkdownDefinition[],
): MarkdownDefinition[] {
  const byId = new Map<string, MarkdownDefinition>();
  const order: string[] = [];

  for (const def of base) {
    if (!def?.id) continue;
    if (!byId.has(def.id)) order.push(def.id);
    byId.set(def.id, def);
  }
  for (const def of incoming) {
    if (!def?.id) continue;
    if (!byId.has(def.id)) order.push(def.id);
    byId.set(def.id, def);
  }

  return order.map((id) => byId.get(id)!);
}

/**
 * Normalizes any single `PipelineState` (from v1 localStorage, imported pipeline.json,
 * or presets) to current schema invariants.
 */
export function normalizePipelineState(parsed: PipelineState): PipelineState {
  const definitions = normalizeDefinitionsList(
    Array.isArray(parsed.definitions) ? parsed.definitions : [],
  );

  const targetHarness: WorkflowHarness =
    parsed.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';

  const normalizedMcpServers = Array.isArray(parsed.mcpServers)
    ? parsed.mcpServers.map(normalizeMcpServer)
    : STARTER_MCP_SERVERS.map((s) => normalizeMcpServer(s));

  const validMcpIds = new Set(normalizedMcpServers.map((s) => s.id));
  const normalizedMcpServerIds = Array.isArray(parsed.workflow.mcpServerIds)
    ? parsed.workflow.mcpServerIds.filter((id) => validMcpIds.has(id))
    : [];

  const normalizedBinaryFiles: BinaryFileAsset[] = Array.isArray(parsed.binaryFiles)
    ? parsed.binaryFiles.filter((f): f is BinaryFileAsset => Boolean(f && typeof f.id === 'string'))
    : [];

  return {
    ...parsed,
    workflow: {
      ...parsed.workflow,
      workflowPolicyIds: getWorkflowPolicyIds(parsed.workflow, definitions),
      networkPolicy: parseNetworkPolicy(parsed.workflow.networkPolicy),
      targetHarness,
      globalBinaryFileIds: Array.isArray(parsed.workflow.globalBinaryFileIds)
        ? parsed.workflow.globalBinaryFileIds.filter((id) => typeof id === 'string')
        : [],
      mcpServerIds: normalizedMcpServerIds,
      variables: Array.isArray(parsed.workflow.variables) ? parsed.workflow.variables : [],
    },
    definitions,
    mcpServers: normalizedMcpServers,
    binaryFiles: normalizedBinaryFiles,
    canvasAnnotations: normalizeCanvasAnnotations(parsed.canvasAnnotations, parsed.stations),
  };
}

interface RawV2WorkflowEntry {
  id: string;
  updatedAt?: string;
  workflow?: WorkflowConfig;
  stations?: CanvasStation[];
  edges?: PipelineEdge[];
  canvasAnnotations?: CanvasAnnotations;
  state?: Partial<PipelineState>;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function isValidWorkflowGraph(
  workflow: unknown,
  stations: unknown,
  edges: unknown,
): workflow is WorkflowConfig {
  return (
    isPlainObject(workflow) &&
    typeof workflow.title === 'string' &&
    Array.isArray(stations) &&
    Array.isArray(edges)
  );
}

/**
 * Versioned workspace migration pipeline:
 * - v0 (legacy single `PipelineState`) -> v2 shared-library `WorkspaceCollection`
 * - v1 (`WorkspaceCollection` with duplicated per-workflow libraries) -> v2 shared-library `WorkspaceCollection`
 * - v2 (root `definitions` + `mcpServers` + lean or hydrated workflows) -> normalized v2 `WorkspaceCollection`
 */
export function migrateWorkspacePayload(raw: unknown): WorkspaceCollection | null {
  if (!isPlainObject(raw)) return null;

  // Case A: Legacy single PipelineState (v0)
  if (
    !Array.isArray(raw.workflows) &&
    isValidWorkflowGraph(raw.workflow, raw.stations, raw.edges) &&
    Array.isArray(raw.definitions)
  ) {
    const normalized = normalizePipelineState(raw as unknown as PipelineState);
    const definitions = normalized.definitions;
    const mcpServers = normalized.mcpServers || [];
    const binaryFiles = normalized.binaryFiles || [];
    return {
      version: CURRENT_WORKSPACE_SCHEMA_VERSION,
      activeWorkflowId: 'wf-default',
      definitions,
      mcpServers,
      binaryFiles,
      workflows: [
        {
          id: 'wf-default',
          updatedAt: new Date().toISOString(),
          state: {
            ...normalized,
            definitions,
            mcpServers,
            binaryFiles,
          },
        },
      ],
    };
  }

  // Case B: WorkspaceCollection (v1 or v2)
  if (!Array.isArray(raw.workflows) || raw.workflows.length === 0) {
    return null;
  }

  const rawEntries = raw.workflows as RawV2WorkflowEntry[];
  const requestedActiveId =
    typeof raw.activeWorkflowId === 'string' ? raw.activeWorkflowId : '';

  // Validate every workflow entry has a valid graph (either lean v2 fields or v1 `state`)
  const parsedEntries: {
    id: string;
    updatedAt: string;
    workflow: WorkflowConfig;
    stations: CanvasStation[];
    edges: PipelineEdge[];
    canvasAnnotations?: unknown;
    localDefs: MarkdownDefinition[];
    localMcp?: McpServerConfig[];
  }[] = [];

  for (const entry of rawEntries) {
    if (!isPlainObject(entry) || typeof entry.id !== 'string') return null;

    const wf = entry.workflow ?? entry.state?.workflow;
    const stations = entry.stations ?? entry.state?.stations;
    const edges = entry.edges ?? entry.state?.edges;
    if (!isValidWorkflowGraph(wf, stations, edges)) return null;

    // For v1 payloads, `state.definitions` must be an array unless root `definitions` exists
    const localDefs = Array.isArray(entry.state?.definitions) ? entry.state.definitions : [];
    const localMcp = Array.isArray(entry.state?.mcpServers) ? entry.state.mcpServers : undefined;
    if (!Array.isArray(raw.definitions) && !Array.isArray(entry.state?.definitions)) {
      return null;
    }

    parsedEntries.push({
      id: entry.id,
      updatedAt:
        typeof entry.updatedAt === 'string' ? entry.updatedAt : new Date().toISOString(),
      workflow: wf,
      stations: stations as CanvasStation[],
      edges: edges as PipelineEdge[],
      canvasAnnotations: entry.canvasAnnotations ?? entry.state?.canvasAnnotations,
      localDefs,
      localMcp,
    });
  }

  const activeWorkflowId = parsedEntries.some((e) => e.id === requestedActiveId)
    ? requestedActiveId
    : parsedEntries[0].id;

  // Build unified shared definitions & MCP servers (root library first, then non-active workflows,
  // then active workflow last so the user's most recently edited copy wins any v1 conflict).
  let sharedDefs: MarkdownDefinition[] = Array.isArray(raw.definitions)
    ? (raw.definitions as MarkdownDefinition[])
    : [];
  let sharedMcp: McpServerConfig[] = Array.isArray(raw.mcpServers)
    ? (raw.mcpServers as McpServerConfig[]).map(normalizeMcpServer)
    : [];
  let sawAnyMcpArray = Array.isArray(raw.mcpServers);

  const orderedForMerge = [
    ...parsedEntries.filter((e) => e.id !== activeWorkflowId),
    ...parsedEntries.filter((e) => e.id === activeWorkflowId),
  ];

  for (const entry of orderedForMerge) {
    if (entry.localDefs.length > 0) {
      sharedDefs = mergeSharedDefinitions(sharedDefs, entry.localDefs);
    }
    if (entry.localMcp) {
      sawAnyMcpArray = true;
      sharedMcp = mergeMcpServers(sharedMcp, entry.localMcp);
    }
  }

  const normalizedDefs = normalizeDefinitionsList(sharedDefs);
  const normalizedMcp = sawAnyMcpArray
    ? sharedMcp.map(normalizeMcpServer)
    : STARTER_MCP_SERVERS.map((s) => normalizeMcpServer(s));

  const validMcpIds = new Set(normalizedMcp.map((s) => s.id));

  const sharedBinaryFiles: BinaryFileAsset[] = Array.isArray(raw.binaryFiles)
    ? (raw.binaryFiles as BinaryFileAsset[]).filter(
        (f): f is BinaryFileAsset => Boolean(f && typeof f.id === 'string'),
      )
    : [];

  const workflows: SavedWorkflowRecord[] = parsedEntries.map((entry) => {
    const targetHarness: WorkflowHarness =
      entry.workflow.targetHarness === 'github-claude' ? 'github-claude' : 'opencode';
    const mcpServerIds = Array.isArray(entry.workflow.mcpServerIds)
      ? entry.workflow.mcpServerIds.filter((id) => validMcpIds.has(id))
      : [];

    return {
      id: entry.id,
      updatedAt: entry.updatedAt,
      state: {
        workflow: {
          ...entry.workflow,
          workflowPolicyIds: getWorkflowPolicyIds(entry.workflow, normalizedDefs),
          networkPolicy: parseNetworkPolicy(entry.workflow.networkPolicy),
          targetHarness,
          globalBinaryFileIds: Array.isArray(entry.workflow.globalBinaryFileIds)
            ? entry.workflow.globalBinaryFileIds.filter((id) => typeof id === 'string')
            : [],
          mcpServerIds,
          variables: Array.isArray(entry.workflow.variables) ? entry.workflow.variables : [],
        },
        definitions: normalizedDefs,
        mcpServers: normalizedMcp,
        binaryFiles: sharedBinaryFiles,
        stations: entry.stations,
        edges: entry.edges,
        canvasAnnotations: normalizeCanvasAnnotations(entry.canvasAnnotations, entry.stations),
      },
    };
  });

  return {
    version: CURRENT_WORKSPACE_SCHEMA_VERSION,
    activeWorkflowId,
    definitions: normalizedDefs,
    mcpServers: normalizedMcp,
    binaryFiles: sharedBinaryFiles,
    workflows,
  };
}
