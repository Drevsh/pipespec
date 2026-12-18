import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import {
  addWorkflowToWorkspace,
  createInitialWorkspace,
  deleteWorkspaceWorkflow,
  duplicateWorkspaceWorkflow,
  getActiveWorkflowRecord,
  parseWorkspaceBackup,
  serializeWorkspaceBackup,
  switchWorkspaceWorkflow,
  upsertActiveWorkflowState,
} from './workspaceStore';

test('workspaceStore supports adding, switching, duplicating, and deleting workflows while guarding last workflow', () => {
  const initial = createInitialPipelineState('opencode');
  initial.canvasAnnotations = {
    phaseFrames: [{
      id: 'phase-copy',
      label: 'Copy me',
      stationIds: [initial.stations[0].id],
    }],
    stickyNotes: [{ id: 'note-copy', text: 'Copy me too', x: 15, y: 30 }],
  };
  let ws = createInitialWorkspace(initial, '2026-12-04T00:00:00.000Z', 'wf-1');

  assert.equal(ws.version, 2);
  assert.equal(ws.workflows.length, 1);
  assert.equal(getActiveWorkflowRecord(ws).id, 'wf-1');

  // Guard: deleting the only workflow does nothing
  ws = deleteWorkspaceWorkflow(ws, 'wf-1');
  assert.equal(ws.workflows.length, 1);

  // Add a second workflow
  const secondState = createInitialPipelineState('github-claude');
  secondState.workflow.title = 'Claude Release Flow';
  const added = addWorkflowToWorkspace(ws, secondState, '2026-12-04T01:00:00.000Z', 'wf-2');
  ws = added.workspace;

  assert.equal(ws.workflows.length, 2);
  assert.equal(ws.activeWorkflowId, 'wf-2');

  // Switch back to wf-1 and upsert an edit
  ws = switchWorkspaceWorkflow(ws, 'wf-1');
  assert.equal(ws.activeWorkflowId, 'wf-1');
  const edited = {
    ...initial,
    workflow: { ...initial.workflow, title: 'Updated Feature Pipeline' },
  };
  ws = upsertActiveWorkflowState(ws, edited, '2026-12-04T02:00:00.000Z');
  assert.equal(getActiveWorkflowRecord(ws).state.workflow.title, 'Updated Feature Pipeline');

  // Duplicate wf-1
  const dup = duplicateWorkspaceWorkflow(ws, 'wf-1', '2026-12-04T03:00:00.000Z');
  assert.ok(dup.record);
  assert.equal(dup.record.state.workflow.title, 'Updated Feature Pipeline (Copy)');
  assert.deepEqual(dup.record.state.canvasAnnotations, initial.canvasAnnotations);
  ws = dup.workspace;
  assert.equal(ws.workflows.length, 3);
  assert.equal(ws.activeWorkflowId, dup.record.id);

  // Delete active duplicate -> switches cleanly to remaining workflow
  ws = deleteWorkspaceWorkflow(ws, dup.record.id);
  assert.equal(ws.workflows.length, 2);
  assert.notEqual(ws.activeWorkflowId, dup.record.id);
});

test('workspaceStore shares edited definitions and MCP servers across all workflows automatically', () => {
  const s1 = createInitialPipelineState('opencode');
  const s2 = createInitialPipelineState('github-claude');
  s2.workflow.title = 'Second Pipeline';

  let ws = createInitialWorkspace(s1, '2026-12-04T00:00:00.000Z', 'wf-1');
  ws = addWorkflowToWorkspace(ws, s2, '2026-12-04T01:00:00.000Z', 'wf-2').workspace;

  // Add a brand-new MCP server while on wf-2
  const activeState = getActiveWorkflowRecord(ws).state;
  const newMcp = {
    id: 'mcp-shared-sync',
    key: 'shared-sync',
    name: 'Shared Sync MCP',
    description: 'Available across every workflow',
    opencodeJson: JSON.stringify({ type: 'local', command: ['npx', 'shared-sync'] }),
    githubJson: JSON.stringify({ type: 'stdio', command: 'npx', args: ['shared-sync'] }),
  };
  ws = upsertActiveWorkflowState(ws, {
    ...activeState,
    mcpServers: [newMcp, ...(activeState.mcpServers || [])],
  });

  // Switch back to wf-1: wf-1 immediately has the new MCP server in its shared library
  ws = switchWorkspaceWorkflow(ws, 'wf-1');
  const wf1State = getActiveWorkflowRecord(ws).state;
  assert.ok(wf1State.mcpServers?.some((s) => s.id === 'mcp-shared-sync'));
  assert.equal(wf1State.mcpServers, ws.mcpServers);
});

test('workspaceStore serializes compact v2 backups and parses round-trip cleanly', () => {
  const s1 = createInitialPipelineState('opencode');
  s1.canvasAnnotations = {
    phaseFrames: [{
      id: 'phase-backup',
      label: 'Release gate',
      stationIds: [s1.stations[0].id],
    }],
    stickyNotes: [{ id: 'note-backup', text: 'Review checkpoint', x: 120, y: 240 }],
  };
  const s2 = createInitialPipelineState('github-claude');
  s2.workflow.title = 'Second Pipeline';

  let ws = createInitialWorkspace(s1, '2026-12-04T00:00:00.000Z', 'wf-a');
  ws = addWorkflowToWorkspace(ws, s2, '2026-12-04T01:00:00.000Z', 'wf-b').workspace;

  const json = serializeWorkspaceBackup(ws);
  const rawObj = JSON.parse(json);
  assert.equal(rawObj.version, 2);
  assert.ok(Array.isArray(rawObj.definitions));
  assert.ok(Array.isArray(rawObj.mcpServers));
  // Lean per-workflow records do not duplicate definitions inside each workflow entry
  assert.equal(rawObj.workflows[0].definitions, undefined);

  const parsed = parseWorkspaceBackup(json);
  assert.ok('workspace' in parsed);
  assert.equal(parsed.workspace.version, 2);
  assert.equal(parsed.workspace.workflows.length, 2);
  assert.equal(parsed.workspace.activeWorkflowId, 'wf-b');
  assert.deepEqual(parsed.workspace.workflows.find((workflow) => workflow.id === 'wf-a')?.state.canvasAnnotations, s1.canvasAnnotations);

  const invalid = parseWorkspaceBackup('{"foo":"bar"}');
  assert.ok('error' in invalid);
});
