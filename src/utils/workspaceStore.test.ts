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
  let ws = createInitialWorkspace(initial, '2026-12-04T00:00:00.000Z', 'wf-1');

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
  ws = dup.workspace;
  assert.equal(ws.workflows.length, 3);
  assert.equal(ws.activeWorkflowId, dup.record.id);

  // Delete active duplicate -> switches cleanly to remaining workflow
  ws = deleteWorkspaceWorkflow(ws, dup.record.id);
  assert.equal(ws.workflows.length, 2);
  assert.notEqual(ws.activeWorkflowId, dup.record.id);
});

test('workspaceStore serializes and parses full workspace backup JSON round-trip', () => {
  const s1 = createInitialPipelineState('opencode');
  const s2 = createInitialPipelineState('github-claude');
  s2.workflow.title = 'Second Pipeline';

  let ws = createInitialWorkspace(s1, '2026-12-04T00:00:00.000Z', 'wf-a');
  ws = addWorkflowToWorkspace(ws, s2, '2026-12-04T01:00:00.000Z', 'wf-b').workspace;

  const json = serializeWorkspaceBackup(ws);
  const parsed = parseWorkspaceBackup(json);
  assert.ok('workspace' in parsed);
  assert.equal(parsed.workspace.workflows.length, 2);
  assert.equal(parsed.workspace.activeWorkflowId, 'wf-b');

  const invalid = parseWorkspaceBackup('{"foo":"bar"}');
  assert.ok('error' in invalid);
});
