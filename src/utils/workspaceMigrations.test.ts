import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import {
  CURRENT_WORKSPACE_SCHEMA_VERSION,
  migrateWorkspacePayload,
  normalizePipelineState,
} from './workspaceMigrations';

test('migrateWorkspacePayload upgrades legacy v0 single PipelineState and legacy structured MCP servers to v2', () => {
  const starter = createInitialPipelineState('opencode');
  const legacyPayload = {
    ...starter,
    mcpServers: [
      {
        id: 'mcp-legacy',
        key: 'legacy-db',
        name: 'Legacy DB',
        description: 'Pre-JSON structured MCP server',
        transport: 'stdio',
        command: 'npx',
        args: ['-y', '@acme/legacy-db'],
        env: { DB_URL: '${env:DB_URL}' },
      },
    ],
    workflow: {
      ...starter.workflow,
      mcpServerIds: ['mcp-legacy', 'non-existent-id'],
    },
  };

  const migrated = migrateWorkspacePayload(legacyPayload);
  assert.ok(migrated);
  assert.equal(migrated.version, CURRENT_WORKSPACE_SCHEMA_VERSION);
  assert.equal(migrated.workflows.length, 1);
  assert.equal(migrated.mcpServers.length, 1);
  assert.ok(migrated.mcpServers[0].opencodeJson?.includes('"type": "local"'));
  assert.ok(migrated.mcpServers[0].githubJson?.includes('"type": "stdio"'));
  // Stale MCP reference pruned
  assert.deepEqual(migrated.workflows[0].state.workflow.mcpServerIds, ['mcp-legacy']);
});

test('migrateWorkspacePayload merges v1 per-workflow libraries into a single v2 root library where active workflow wins conflicts', () => {
  const s1 = createInitialPipelineState('opencode');
  const s2 = createInitialPipelineState('github-claude');
  s2.workflow.title = 'GitHub Release';

  // Custom definition unique to wf-1
  const defFromWf1 = {
    id: 'def-custom-1',
    kind: 'skill' as const,
    name: 'Custom Skill One',
    filename: 'custom-skill-one.md',
    description: 'From wf-1',
    content: '---\nname: custom-skill-one\ndescription: From wf-1\n---\n# Body',
    tags: ['custom'],
  };

  // Conflicting MCP server edited in active workflow (wf-2)
  const mcpV1Old = {
    id: 'mcp-shared',
    key: 'shared-tool',
    name: 'Shared Tool Old',
    description: 'Old version',
    opencodeJson: JSON.stringify({ type: 'local', command: ['old-cmd'] }),
  };
  const mcpV1New = {
    id: 'mcp-shared',
    key: 'shared-tool',
    name: 'Shared Tool Updated',
    description: 'Updated version in active workflow',
    opencodeJson: JSON.stringify({ type: 'local', command: ['new-cmd'] }),
  };

  const v1Backup = {
    format: 'pipespec-workspace',
    version: 1,
    activeWorkflowId: 'wf-2',
    workflows: [
      {
        id: 'wf-1',
        updatedAt: '2026-12-01T00:00:00.000Z',
        state: {
          ...s1,
          definitions: [defFromWf1, ...s1.definitions],
          mcpServers: [mcpV1Old],
        },
      },
      {
        id: 'wf-2',
        updatedAt: '2026-12-02T00:00:00.000Z',
        state: {
          ...s2,
          mcpServers: [mcpV1New],
        },
      },
    ],
  };

  const migrated = migrateWorkspacePayload(v1Backup);
  assert.ok(migrated);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.activeWorkflowId, 'wf-2');
  // Both workflows share the merged library including defFromWf1
  assert.ok(migrated.definitions.some((d) => d.id === 'def-custom-1'));
  assert.equal(migrated.workflows[0].state.definitions, migrated.definitions);
  assert.equal(migrated.workflows[1].state.definitions, migrated.definitions);
  // Active workflow's updated MCP server won the merge
  const mergedTool = migrated.mcpServers.find((s) => s.id === 'mcp-shared');
  assert.equal(mergedTool?.name, 'Shared Tool Updated');
  assert.ok(mergedTool?.opencodeJson?.includes('new-cmd'));
});

test('normalizePipelineState migrates legacy starter agent frontmatter automatically', () => {
  const starter = createInitialPipelineState('opencode');
  const firstAgent = starter.definitions.find((d) => d.kind === 'agent')!;
  const legacyState = {
    ...starter,
    definitions: starter.definitions.map((d) =>
      d.id === firstAgent.id
        ? { ...d, content: '---\ntype: agent\nname: Old\n---\n# Old body' }
        : d,
    ),
  };

  const normalized = normalizePipelineState(legacyState);
  const migratedAgent = normalized.definitions.find((d) => d.id === firstAgent.id)!;
  assert.equal(migratedAgent.content, firstAgent.content);
});

test('legacy workflows default to empty annotations and normalization removes dangling frame members', () => {
  const state = createInitialPipelineState();
  const legacy = { ...state } as typeof state & { canvasAnnotations?: unknown };
  delete legacy.canvasAnnotations;
  assert.deepEqual(normalizePipelineState(legacy).canvasAnnotations, {
    phaseFrames: [],
    stickyNotes: [],
  });

  const normalized = normalizePipelineState({
    ...state,
    canvasAnnotations: {
      phaseFrames: [{
        id: 'phase',
        label: 'Build',
        stationIds: [state.stations[0].id, 'deleted-station'],
      }],
      stickyNotes: [],
    },
  });
  assert.deepEqual(normalized.canvasAnnotations?.phaseFrames[0].stationIds, [
    state.stations[0].id,
  ]);
});
