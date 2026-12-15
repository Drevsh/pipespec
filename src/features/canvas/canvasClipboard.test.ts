import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasStation, PipelineEdge } from '../../types/pipeline';
import { buildClipboardPayload, materializePastedSubgraph } from './canvasClipboard';

const stations: CanvasStation[] = [
  {
    id: 'st-1',
    definitionId: 'def-1',
    label: 'Intake',
    x: 48,
    y: 72,
    agentIds: ['ag-1'],
    skillIds: ['sk-1'],
  },
  {
    id: 'st-2',
    definitionId: 'def-2',
    label: 'Architect',
    x: 360,
    y: 72,
    agentIds: [],
    skillIds: ['sk-2'],
  },
  {
    id: 'st-3',
    definitionId: 'def-3',
    label: 'QA',
    x: 680,
    y: 72,
    agentIds: [],
    skillIds: [],
  },
];

const edges: PipelineEdge[] = [
  { id: 'e-1', sourceId: 'st-1', targetId: 'st-2', label: 'spec.md' },
  { id: 'e-2', sourceId: 'st-2', targetId: 'st-3', label: 'arch.md' },
];

test('copies selected stations and only internal edges connecting them', () => {
  const payload = buildClipboardPayload(['st-1', 'st-2'], stations, edges);
  assert.ok(payload);
  assert.equal(payload.stations.length, 2);
  assert.equal(payload.edges.length, 1);
  assert.equal(payload.edges[0].id, 'e-1');
});

test('materializes pasted subgraph with remapped edge endpoints, unique labels, and progressive offset', () => {
  const payload = buildClipboardPayload(['st-1', 'st-2'], stations, edges);
  assert.ok(payload);

  let counter = 0;
  const makeId = (prefix: 'st' | 'edge') => `${prefix}-new-${++counter}`;

  const firstPaste = materializePastedSubgraph(payload, stations, makeId, 32);
  assert.equal(firstPaste.stations.length, 2);
  assert.equal(firstPaste.edges.length, 1);
  assert.equal(firstPaste.stations[0].label, 'Intake (Copy)');
  assert.equal(firstPaste.stations[0].x, 80);
  assert.equal(firstPaste.stations[0].y, 104);
  assert.equal(firstPaste.edges[0].sourceId, firstPaste.stations[0].id);
  assert.equal(firstPaste.edges[0].targetId, firstPaste.stations[1].id);
  assert.equal(firstPaste.edges[0].label, 'spec.md');

  const secondPaste = materializePastedSubgraph(
    { ...payload, pasteCount: firstPaste.nextPasteCount },
    [...stations, ...firstPaste.stations],
    makeId,
    32,
  );
  assert.equal(secondPaste.stations[0].label, 'Intake (Copy 2)');
  assert.equal(secondPaste.stations[0].x, 112);
  assert.equal(secondPaste.stations[0].y, 136);
});
