import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState, PIPELINE_PRESETS } from '../data/starterLibrary';
import { applyNewWorkflowDefaults } from './workflowDefaults';
import { buildExportManifest } from './workflowGenerator';
import type { WorkflowHarness } from '../types/pipeline';

test('new blank workflows get harness-compatible defaults that survive export', () => {
  for (const harness of ['opencode', 'github-claude'] as WorkflowHarness[]) {
    const starter = createInitialPipelineState(harness);
    const blank = {
      ...starter,
      workflow: { ...starter.workflow, globalAgentIds: [], globalSkillIds: [], workflowTemplateId: null },
      stations: [],
      edges: [],
    };
    const result = applyNewWorkflowDefaults(blank);
    assert.ok('state' in result);
    const orchestrator = harness === 'opencode' ? 'agent-orchestrator' : 'agent-claude-orchestrator';
    assert.deepEqual(result.state.workflow.globalAgentIds, [orchestrator]);
    assert.equal(result.state.workflow.workflowTemplateId, 'workflow-strict-handoff');
    assert.deepEqual(result.state.stations, []);
    const manifest = buildExportManifest(result.state);
    assert.ok(manifest.some((entry) => entry.content === result.state.definitions.find((def) => def.id === orchestrator)?.content));
    assert.ok(manifest.some((entry) => entry.path === 'workflows/strict-artifact-handoff.md'));
  }
});

test('preset defaults are assigned without duplicating an existing orchestrator', () => {
  const preset = PIPELINE_PRESETS[1].build('opencode');
  const result = applyNewWorkflowDefaults(preset);
  assert.ok('state' in result);
  assert.deepEqual(result.state.workflow.globalAgentIds, ['agent-orchestrator']);
  assert.equal(result.state.workflow.workflowTemplateId, 'workflow-strict-handoff');
  assert.deepEqual(result.state.workflow.globalSkillIds, preset.workflow.globalSkillIds);
});

test('missing built-in defaults are restored without replacing existing definitions', () => {
  const state = createInitialPipelineState('github-claude');
  const custom = { ...state.definitions[0], description: 'Custom description' };
  state.definitions = state.definitions
    .filter((def) => !['agent-claude-orchestrator', 'workflow-strict-handoff', custom.id].includes(def.id))
    .concat(custom);
  const result = applyNewWorkflowDefaults(state);
  assert.ok('state' in result);
  assert.equal(result.state.definitions.find((def) => def.id === custom.id), custom);
  assert.ok(result.state.definitions.some((def) => def.id === 'agent-claude-orchestrator'));
  assert.ok(result.state.definitions.some((def) => def.id === 'workflow-strict-handoff'));
});

test('conflicting built-in IDs report an error instead of replacing existing definitions', () => {
  const state = createInitialPipelineState('opencode');
  state.definitions = state.definitions.map((def) =>
    def.id === 'agent-orchestrator' ? { ...def, kind: 'station' } : def,
  );
  const result = applyNewWorkflowDefaults(state);
  assert.ok('error' in result);
  assert.match(result.error, /not a compatible agent/);
});
