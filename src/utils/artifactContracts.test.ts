import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import { analyzeArtifactContracts, findArtifactDependencies, findArtifactMatches } from './artifactContracts';
import type { CanvasStation, MarkdownDefinition, PipelineEdge } from '../types/pipeline';

function artifactStation(id: string, inputs: string[] = [], outputs: string[] = []): {
  station: CanvasStation;
  definition: MarkdownDefinition;
} {
  return {
    station: { id, definitionId: id, label: id, x: 0, y: 0, agentIds: [], skillIds: [] },
    definition: { id, kind: 'station', name: id, filename: `${id}.md`, description: '', tags: [], content: '', inputs, outputs },
  };
}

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

test('used outputs include direct and transitive consumers but not disconnected or retry-only consumers', () => {
  const nodes = [
    artifactStation('a', [], [' Spec.md ', 'Unused.md', 'retry.md']),
    artifactStation('b', ['spec.MD'], ['build.md']),
    artifactStation('c', ['SPEC.md', 'BUILD.md']),
    artifactStation('disconnected', ['unused.md']),
    artifactStation('retry', ['retry.md']),
  ];
  const state = {
    ...createInitialPipelineState(),
    stations: nodes.map((node) => node.station),
    definitions: nodes.map((node) => node.definition),
    edges: [
      { id: 'ab', sourceId: 'a', targetId: 'b' },
      { id: 'bc', sourceId: 'b', targetId: 'c' },
      { id: 'ar', sourceId: 'a', targetId: 'retry', conditionType: 'retry' as const },
    ],
  };
  const contracts = analyzeArtifactContracts(state);
  assert.deepEqual(contracts.a.usedOutputs, ['Spec.md']);
  assert.deepEqual(contracts.b.usedOutputs, ['build.md']);
  assert.deepEqual(contracts.c.usedOutputs, []);
  assert.deepEqual(contracts.b.satisfiedInputs, ['spec.MD']);
  assert.deepEqual(contracts.c.satisfiedInputs, ['SPEC.md', 'BUILD.md']);
});

test('artifact dependencies connect matching upstream stations without duplicating direct edges', () => {
  const nodes = [
    artifactStation('a', [], [' Spec.md ', 'Report  File', 'SPEC.md']),
    artifactStation('b', [], ['spec.md']),
    artifactStation('c', ['spec.MD', 'report file', 'unmatched']),
    artifactStation('unconnected', [], ['spec.md']),
  ];
  const edges: PipelineEdge[] = [
    { id: 'ab', sourceId: 'a', targetId: 'b' },
    { id: 'bc', sourceId: 'b', targetId: 'c' },
  ];
  const dependencies = findArtifactDependencies(nodes.map((n) => n.station), edges, nodes.map((n) => n.definition));
  assert.deepEqual(dependencies, [{ sourceId: 'a', targetId: 'c', artifacts: ['Spec.md', 'Report  File'] }]);
  assert.deepEqual(findArtifactDependencies(nodes.map((n) => n.station), [
    ...edges,
    { id: 'ca', sourceId: 'c', targetId: 'a', conditionType: 'retry' },
  ], nodes.map((n) => n.definition)), []);
});

test('artifact tracing includes direct and transitive matches but excludes disconnected and retry-only paths', () => {
  const nodes = [
    artifactStation('a', [], [' Spec.md ']),
    artifactStation('b', ['spec.md']),
    artifactStation('c', ['SPEC.MD']),
    artifactStation('d', ['spec.md']),
  ];
  assert.deepEqual(findArtifactMatches(nodes.map((n) => n.station), [
    { id: 'ab', sourceId: 'a', targetId: 'b' },
    { id: 'bc', sourceId: 'b', targetId: 'c' },
    { id: 'ad', sourceId: 'a', targetId: 'd', conditionType: 'retry' },
  ], nodes.map((n) => n.definition)), [
    { sourceId: 'a', targetId: 'b', artifacts: ['Spec.md'] },
    { sourceId: 'a', targetId: 'c', artifacts: ['Spec.md'] },
  ]);
});

test('artifact dependencies ignore retry paths and ambiguous cyclic ancestry', () => {
  const nodes = [
    artifactStation('a', ['result'], ['result']),
    artifactStation('b'),
    artifactStation('c', ['result'], ['result']),
  ];
  const stations = nodes.map((n) => n.station);
  const definitions = nodes.map((n) => n.definition);
  const edges: PipelineEdge[] = [
    { id: 'ab', sourceId: 'a', targetId: 'b' },
    { id: 'bc', sourceId: 'b', targetId: 'c' },
    { id: 'ca', sourceId: 'c', targetId: 'a', conditionType: 'retry' },
  ];
  assert.deepEqual(findArtifactDependencies(stations, edges, definitions), []);
  const withoutDirectRetry = edges.slice(0, 2);
  assert.deepEqual(findArtifactDependencies(stations, withoutDirectRetry, definitions), [
    { sourceId: 'a', targetId: 'c', artifacts: ['result'] },
  ]);
  assert.deepEqual(findArtifactDependencies(stations, [
    edges[0],
    { ...edges[1], conditionType: 'retry' },
  ], definitions), []);
  assert.deepEqual(findArtifactDependencies(stations, [
    ...withoutDirectRetry,
    { id: 'cycle', sourceId: 'c', targetId: 'a' },
  ], definitions), []);
});
