import type {
  BinaryFileAsset,
  MarkdownDefinition,
  McpServerConfig,
  PipelineState,
} from '../types/pipeline.ts';
import { mergeMcpServers, normalizeMcpServer } from './mcpConfig.ts';
import { applyMandatoryWorkflowPolicies, getWorkflowPolicyIds } from './workflowPolicies.ts';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  mergeSharedDefinitions,
  migrateWorkspacePayload,
  normalizeDefinitionsList,
} from './workspaceMigrations.ts';

export interface SavedWorkflowRecord {
  id: string;
  updatedAt: string;
  state: PipelineState;
}

export interface AppWorkspaceState {
  version: 2;
  activeWorkflowId: string;
  /** Shared workspace library of markdown definitions across all workflows. */
  definitions: MarkdownDefinition[];
  /** Shared workspace library of MCP server configurations across all workflows. */
  mcpServers: McpServerConfig[];
  /** Shared workspace library of binary/reference files across all workflows. */
  binaryFiles?: BinaryFileAsset[];
  workflows: SavedWorkflowRecord[];
}

export type WorkspaceCollection = AppWorkspaceState;

export function generateWorkflowRecordId(): string {
  return `wf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function mergeBinaryFiles(
  base: BinaryFileAsset[],
  incoming: BinaryFileAsset[],
): BinaryFileAsset[] {
  const byId = new Map<string, BinaryFileAsset>();
  const order: string[] = [];
  for (const item of [...base, ...incoming]) {
    if (!item?.id) continue;
    if (!byId.has(item.id)) order.push(item.id);
    byId.set(item.id, item);
  }
  return order.map((id) => byId.get(id)!);
}

/**
 * Ensures every workflow record points to the same canonical shared `definitions`,
 * `mcpServers`, and `binaryFiles` arrays, pruning any deleted references cleanly.
 */
function hydrateWorkspaceRecords(
  workflows: SavedWorkflowRecord[],
  definitions: MarkdownDefinition[],
  mcpServers: McpServerConfig[],
  binaryFiles: BinaryFileAsset[],
): SavedWorkflowRecord[] {
  const validMcpIds = new Set(mcpServers.map((s) => s.id));
  const validDefIds = new Set(definitions.map((d) => d.id));
  const validBinaryIds = new Set(binaryFiles.map((f) => f.id));

  return workflows.map((rec) => {
    const wf = rec.state.workflow;
    const filteredMcpIds = (wf.mcpServerIds || []).filter((id) => validMcpIds.has(id));
    const filteredGlobalAgents = wf.globalAgentIds.filter((id) => validDefIds.has(id));
    const filteredGlobalSkills = wf.globalSkillIds.filter((id) => validDefIds.has(id));
    const filteredGlobalBinaryFiles = (wf.globalBinaryFileIds || []).filter((id) =>
      validBinaryIds.has(id),
    );
    const templateId =
      wf.workflowTemplateId && validDefIds.has(wf.workflowTemplateId)
        ? wf.workflowTemplateId
        : null;

    return {
      ...rec,
      state: {
        ...rec.state,
        workflow: {
          ...wf,
          globalAgentIds: filteredGlobalAgents,
          globalSkillIds: filteredGlobalSkills,
          globalBinaryFileIds: filteredGlobalBinaryFiles,
          workflowTemplateId: templateId,
          workflowPolicyIds: getWorkflowPolicyIds(wf, definitions).filter((id) => validDefIds.has(id)),
          mcpServerIds: filteredMcpIds,
        },
        definitions,
        mcpServers,
        binaryFiles,
      },
    };
  });
}

export function createInitialWorkspace(
  initialState: PipelineState,
  nowIso: string = new Date().toISOString(),
  id: string = 'wf-default',
): WorkspaceCollection {
  const definitions = normalizeDefinitionsList(initialState.definitions || []);
  const mcpServers = (initialState.mcpServers || []).map(normalizeMcpServer);
  const binaryFiles = Array.isArray(initialState.binaryFiles) ? initialState.binaryFiles : [];
  const hydratedState: PipelineState = applyMandatoryWorkflowPolicies({
    ...initialState,
    definitions,
    mcpServers,
    binaryFiles,
  });

  return {
    version: CURRENT_WORKSPACE_SCHEMA_VERSION,
    activeWorkflowId: id,
    definitions,
    mcpServers,
    binaryFiles,
    workflows: [
      {
        id,
        updatedAt: nowIso,
        state: hydratedState,
      },
    ],
  };
}

export function getActiveWorkflowRecord(
  workspace: WorkspaceCollection,
): SavedWorkflowRecord {
  return (
    workspace.workflows.find((w) => w.id === workspace.activeWorkflowId) ||
    workspace.workflows[0]
  );
}

/**
 * Updates the active workflow AND propagates any edits to `definitions` or `mcpServers`
 * across the shared workspace library so all workflows stay in sync.
 */
export function upsertActiveWorkflowState(
  workspace: WorkspaceCollection,
  nextState: PipelineState,
  nowIso: string = new Date().toISOString(),
): WorkspaceCollection {
  const sharedDefs = nextState.definitions;
  const sharedMcp = (nextState.mcpServers || []).map(normalizeMcpServer);
  const sharedBinaryFiles = nextState.binaryFiles ?? workspace.binaryFiles ?? [];

  const exists = workspace.workflows.some((w) => w.id === workspace.activeWorkflowId);
  if (!exists) {
    const id = generateWorkflowRecordId();
    const rawWorkflows = [{ id, updatedAt: nowIso, state: nextState }, ...workspace.workflows];
    return {
      version: CURRENT_WORKSPACE_SCHEMA_VERSION,
      activeWorkflowId: id,
      definitions: sharedDefs,
      mcpServers: sharedMcp,
      binaryFiles: sharedBinaryFiles,
      workflows: hydrateWorkspaceRecords(rawWorkflows, sharedDefs, sharedMcp, sharedBinaryFiles),
    };
  }

  const updatedWorkflows = workspace.workflows.map((w) =>
    w.id === workspace.activeWorkflowId
      ? { ...w, updatedAt: nowIso, state: nextState }
      : w,
  );

  return {
    version: CURRENT_WORKSPACE_SCHEMA_VERSION,
    activeWorkflowId: workspace.activeWorkflowId,
    definitions: sharedDefs,
    mcpServers: sharedMcp,
    binaryFiles: sharedBinaryFiles,
    workflows: hydrateWorkspaceRecords(updatedWorkflows, sharedDefs, sharedMcp, sharedBinaryFiles),
  };
}

export function addWorkflowToWorkspace(
  workspace: WorkspaceCollection,
  state: PipelineState,
  nowIso: string = new Date().toISOString(),
  customId?: string,
): { workspace: WorkspaceCollection; record: SavedWorkflowRecord } {
  const sharedDefs = mergeSharedDefinitions(
    workspace.definitions || [],
    state.definitions || [],
  );
  const sharedMcp = mergeMcpServers(
    workspace.mcpServers || [],
    state.mcpServers || [],
  );
  const sharedBinaryFiles = mergeBinaryFiles(
    workspace.binaryFiles || [],
    state.binaryFiles || [],
  );

  const newRecordId = customId || generateWorkflowRecordId();
  const rawWorkflows: SavedWorkflowRecord[] = [
    {
      id: newRecordId,
      updatedAt: nowIso,
      state: {
        ...state,
        definitions: sharedDefs,
        mcpServers: sharedMcp,
        binaryFiles: sharedBinaryFiles,
      },
    },
    ...workspace.workflows,
  ];

  const hydrated = hydrateWorkspaceRecords(rawWorkflows, sharedDefs, sharedMcp, sharedBinaryFiles);
  const record = hydrated[0];

  return {
    record,
    workspace: {
      version: CURRENT_WORKSPACE_SCHEMA_VERSION,
      activeWorkflowId: record.id,
      definitions: sharedDefs,
      mcpServers: sharedMcp,
      binaryFiles: sharedBinaryFiles,
      workflows: hydrated,
    },
  };
}

export function switchWorkspaceWorkflow(
  workspace: WorkspaceCollection,
  workflowId: string,
): WorkspaceCollection {
  if (!workspace.workflows.some((w) => w.id === workflowId)) {
    return workspace;
  }
  return {
    ...workspace,
    activeWorkflowId: workflowId,
  };
}

export function duplicateWorkspaceWorkflow(
  workspace: WorkspaceCollection,
  workflowId: string,
  nowIso: string = new Date().toISOString(),
): { workspace: WorkspaceCollection; record: SavedWorkflowRecord | null } {
  const source = workspace.workflows.find((w) => w.id === workflowId);
  if (!source) {
    return { workspace, record: null };
  }

  const baseTitle = source.state.workflow.title.replace(/\s*\(Copy(?:\s+\d+)?\)$/i, '');
  const existingTitles = new Set(
    workspace.workflows.map((w) => w.state.workflow.title.trim().toLowerCase()),
  );
  let nextTitle = `${baseTitle} (Copy)`;
  let counter = 2;
  while (existingTitles.has(nextTitle.toLowerCase())) {
    nextTitle = `${baseTitle} (Copy ${counter})`;
    counter += 1;
  }

  const clonedState: PipelineState = {
    workflow: {
      ...JSON.parse(JSON.stringify(source.state.workflow)),
      title: nextTitle,
      slug: `${source.state.workflow.slug}-copy`,
    },
    definitions: workspace.definitions,
    mcpServers: workspace.mcpServers,
    binaryFiles: workspace.binaryFiles || [],
    stations: JSON.parse(JSON.stringify(source.state.stations)),
    edges: JSON.parse(JSON.stringify(source.state.edges)),
    canvasAnnotations: JSON.parse(JSON.stringify(source.state.canvasAnnotations || {
      phaseFrames: [],
      stickyNotes: [],
    })),
  };

  const { workspace: nextWorkspace, record } = addWorkflowToWorkspace(
    workspace,
    clonedState,
    nowIso,
  );
  return { workspace: nextWorkspace, record };
}

export function deleteWorkspaceWorkflow(
  workspace: WorkspaceCollection,
  workflowId: string,
): WorkspaceCollection {
  if (workspace.workflows.length <= 1) {
    return workspace;
  }
  const remaining = workspace.workflows.filter((w) => w.id !== workflowId);
  if (remaining.length === workspace.workflows.length) {
    return workspace;
  }
  const nextActive =
    workspace.activeWorkflowId === workflowId
      ? remaining[0].id
      : workspace.activeWorkflowId;
  return {
    ...workspace,
    activeWorkflowId: nextActive,
    workflows: remaining,
  };
}

/**
 * Serializes a v2 workspace backup with a deduplicated root library and lean per-workflow data.
 */
export function serializeWorkspaceBackup(workspace: WorkspaceCollection): string {
  return JSON.stringify(
    {
      format: 'pipespec-workspace',
      version: CURRENT_WORKSPACE_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      activeWorkflowId: workspace.activeWorkflowId,
      definitions: workspace.definitions,
      mcpServers: workspace.mcpServers,
      binaryFiles: workspace.binaryFiles || [],
      workflows: workspace.workflows.map((w) => ({
        id: w.id,
        updatedAt: w.updatedAt,
        workflow: w.state.workflow,
        stations: w.state.stations,
        edges: w.state.edges,
        canvasAnnotations: w.state.canvasAnnotations,
      })),
    },
    null,
    2,
  );
}

export function parseWorkspaceBackup(
  rawJson: string,
): { workspace: WorkspaceCollection } | { error: string } {
  try {
    const parsed = JSON.parse(rawJson);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.workflows)) {
      return { error: 'File is not a valid PipeSpec workspace backup.' };
    }
    const migrated = migrateWorkspacePayload(parsed);
    if (!migrated) {
      return { error: 'File is not a valid PipeSpec workspace backup.' };
    }
    return { workspace: migrated };
  } catch (error) {
    return { error: error instanceof SyntaxError
      ? 'Could not parse workspace backup JSON.'
      : error instanceof Error ? error.message : 'Could not import workspace backup.' };
  }
}
