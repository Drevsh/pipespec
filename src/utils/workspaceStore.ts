import type { PipelineState } from '../types/pipeline';

export interface SavedWorkflowRecord {
  id: string;
  updatedAt: string;
  state: PipelineState;
}

export interface WorkspaceCollection {
  version: 1;
  activeWorkflowId: string;
  workflows: SavedWorkflowRecord[];
}

export function generateWorkflowRecordId(): string {
  return `wf-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createInitialWorkspace(
  initialState: PipelineState,
  nowIso: string = new Date().toISOString(),
  id: string = 'wf-default',
): WorkspaceCollection {
  return {
    version: 1,
    activeWorkflowId: id,
    workflows: [
      {
        id,
        updatedAt: nowIso,
        state: initialState,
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

export function upsertActiveWorkflowState(
  workspace: WorkspaceCollection,
  nextState: PipelineState,
  nowIso: string = new Date().toISOString(),
): WorkspaceCollection {
  const exists = workspace.workflows.some((w) => w.id === workspace.activeWorkflowId);
  if (!exists) {
    const id = generateWorkflowRecordId();
    return {
      version: 1,
      activeWorkflowId: id,
      workflows: [{ id, updatedAt: nowIso, state: nextState }, ...workspace.workflows],
    };
  }
  return {
    ...workspace,
    workflows: workspace.workflows.map((w) =>
      w.id === workspace.activeWorkflowId
        ? { ...w, updatedAt: nowIso, state: nextState }
        : w,
    ),
  };
}

export function addWorkflowToWorkspace(
  workspace: WorkspaceCollection,
  state: PipelineState,
  nowIso: string = new Date().toISOString(),
  customId?: string,
): { workspace: WorkspaceCollection; record: SavedWorkflowRecord } {
  const record: SavedWorkflowRecord = {
    id: customId || generateWorkflowRecordId(),
    updatedAt: nowIso,
    state,
  };
  return {
    record,
    workspace: {
      version: 1,
      activeWorkflowId: record.id,
      workflows: [record, ...workspace.workflows],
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

  const clonedState: PipelineState = JSON.parse(JSON.stringify(source.state));
  clonedState.workflow.title = nextTitle;
  clonedState.workflow.slug = `${source.state.workflow.slug}-copy`;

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
    version: 1,
    activeWorkflowId: nextActive,
    workflows: remaining,
  };
}

export function serializeWorkspaceBackup(workspace: WorkspaceCollection): string {
  return JSON.stringify(
    {
      format: 'pipespec-workspace',
      version: 1,
      exportedAt: new Date().toISOString(),
      activeWorkflowId: workspace.activeWorkflowId,
      workflows: workspace.workflows,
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
    if (
      parsed &&
      Array.isArray(parsed.workflows) &&
      parsed.workflows.length > 0 &&
      parsed.workflows.every(
        (w: unknown) =>
          typeof w === 'object' &&
          w !== null &&
          typeof (w as SavedWorkflowRecord).id === 'string' &&
          typeof (w as SavedWorkflowRecord).state === 'object' &&
          (w as SavedWorkflowRecord).state !== null &&
          Array.isArray((w as SavedWorkflowRecord).state.stations) &&
          Array.isArray((w as SavedWorkflowRecord).state.edges) &&
          Array.isArray((w as SavedWorkflowRecord).state.definitions),
      )
    ) {
      const workflows = parsed.workflows as SavedWorkflowRecord[];
      const activeId =
        typeof parsed.activeWorkflowId === 'string' &&
        workflows.some((w) => w.id === parsed.activeWorkflowId)
          ? parsed.activeWorkflowId
          : workflows[0].id;
      return {
        workspace: {
          version: 1,
          activeWorkflowId: activeId,
          workflows,
        },
      };
    }
    return { error: 'File is not a valid PipeSpec workspace backup.' };
  } catch {
    return { error: 'Could not parse workspace backup JSON.' };
  }
}
