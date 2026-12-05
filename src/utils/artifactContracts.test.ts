import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import { analyzeArtifactContracts } from './artifactContracts';

test('analyzeArtifactContracts satisfies transitive upstream outputs on starter pipeline', () => {
  const state = createInitialPipelineState();
  const contracts = analyzeArtifactContracts(state);

  assert.equal(contracts['st-intake'].isEntryStation, true);
  assert.equal(contracts['st-intake'].missingInputs.length, 0);
  assert.equal(contracts['st-arch'].missingInputs.length, 0);
  assert.equal(contracts['st-impl'].missingInputs.length, 0);
  assert.equal(contracts['st-qa'].missingInputs.length, 0);
});

test('analyzeArtifactContracts flags missing upstream outputs when stations skip required producers', () => {
  const state = createInitialPipelineState();
  // Wire Requirements Intake directly to Release Packaging (which requires qa-report.md & Source files)
  const mutated = {
    ...state,
    stations: [
      state.stations[0], // st-intake produces spec.md, Acceptance checklist
      {
        id: 'st-rel',
        definitionId: 'station-release-packaging',
        label: 'Release Packaging',
        x: 432,
        y: 48,
        agentIds: ['agent-opencode-qa'],
        skillIds: [],
      },
    ],
    edges: [
      {
        id: 'e-direct',
        sourceId: 'st-intake',
        targetId: 'st-rel',
        label: 'spec.md',
      },
    ],
  };

  const contracts = analyzeArtifactContracts(mutated);
  assert.deepEqual(contracts['st-rel'].missingInputs, ['qa-report.md', 'Source files']);
});

test('analyzeArtifactContracts ignores retry back-edges when computing upstream producers', () => {
  const state = createInitialPipelineState();
  // Add a retry edge from QA back to Implementation
  const withRetry = {
    ...state,
    edges: [
      ...state.edges,
      {
        id: 'e-retry',
        sourceId: 'st-qa',
        targetId: 'st-impl',
        conditionType: 'retry' as const,
        maxRetries: 2,
        label: 'fix defects',
      },
    ],
  };

  const contracts = analyzeArtifactContracts(withRetry);
  // Implementation should NOT list qa-report.md from QA as an upstream output
  assert.equal(contracts['st-impl'].availableUpstreamOutputs.includes('qa-report.md'), false);
  assert.equal(contracts['st-impl'].missingInputs.length, 0);
});
