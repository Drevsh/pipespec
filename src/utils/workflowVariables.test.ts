import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import {
  extractVariableReferences,
  findUndefinedVariables,
  sanitizeVariableKey,
  substituteVariables,
} from './workflowVariables';

test('sanitizeVariableKey normalizes arbitrary names to lowercase snake_case', () => {
  assert.equal(sanitizeVariableKey(' Target Branch! '), 'target_branch');
  assert.equal(sanitizeVariableKey('API--Key__v2'), 'api_key_v2');
  assert.equal(sanitizeVariableKey('   '), '');
});

test('extractVariableReferences and substituteVariables handle defined and unknown tokens', () => {
  const text = 'Run {{test_cmd}} on {{ target_branch }} with {{unknown_var}} and {{test_cmd}}';
  assert.deepEqual(extractVariableReferences(text), [
    'test_cmd',
    'target_branch',
    'unknown_var',
  ]);

  const resolved = substituteVariables(text, [
    { id: '1', key: 'test_cmd', defaultValue: 'npm test' },
    { id: '2', key: 'target_branch', defaultValue: 'main' },
  ]);

  assert.equal(resolved, 'Run npm test on main with {{unknown_var}} and npm test');
});

test('findUndefinedVariables flags missing variables across workflow, stations, and edges', () => {
  const state = createInitialPipelineState();
  state.stations[0].notes = 'Deploy to {{deploy_env}} targeting {{target_branch}}';
  state.edges[0].approvalPrompt = 'Sign off for {{approver_role}}';

  const undefinedRefs = findUndefinedVariables(state);
  const keys = undefinedRefs.map((u) => u.key).sort();
  assert.deepEqual(keys, ['approver_role', 'deploy_env']);
});
