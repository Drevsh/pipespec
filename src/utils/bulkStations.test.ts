import test from 'node:test';
import assert from 'node:assert/strict';
import { createInitialPipelineState } from '../data/starterLibrary';
import type { PipelineState } from '../types/pipeline';
import { applyBulkStationAction } from './bulkStations';
import { commitHistoryChange, createHistoryState, redoHistory, undoHistory } from './historyReducer';

function fixture(): PipelineState {
  const state = createInitialPipelineState();
  return {
    ...state,
    stations: [
      { ...state.stations[0], id: 'a', label: 'Alpha', x: 0, y: 90 },
      { ...state.stations[1], id: 'b', label: 'Beta', x: 30, y: 10 },
      { ...state.stations[2], id: 'c', label: 'Gamma', x: 100, y: 30 },
    ],
    edges: [
      { id: 'ab', sourceId: 'a', targetId: 'b', label: 'artifact' },
      { id: 'bc', sourceId: 'b', targetId: 'c' },
    ],
    canvasAnnotations: {
      phaseFrames: [{ id: 'frame', label: 'Build', stationIds: ['a', 'c'] }],
      stickyNotes: [{ id: 'note', text: 'Keep', x: 1, y: 2 }],
    },
  };
}

test('duplicate copies only internal edges and is a single undoable change', () => {
  const state = fixture();
  let nextId = 0;
  const result = applyBulkStationAction(state, ['a', 'b'], { kind: 'duplicate' }, (prefix) => `${prefix}-${++nextId}`);
  const copies = result.stations.slice(3);
  assert.deepEqual(copies.map((s) => [s.label, s.x, s.y]), [['Alpha (Copy)', 32, 122], ['Beta (Copy)', 62, 42]]);
  assert.deepEqual(copies[0].agentIds, state.stations[0].agentIds);
  assert.deepEqual(result.edges[2], { id: 'edge-3', sourceId: copies[0].id, targetId: copies[1].id, label: 'artifact' });
  assert.equal(result.edges.length, 3);
  const history = commitHistoryChange(createHistoryState(state), result, 'Duplicate stations');
  assert.equal(history.past.length, 1);
  const undone = undoHistory(history).history;
  assert.deepEqual(undone.present, state);
  assert.deepEqual(redoHistory(undone).history.present, result);
});

test('delete removes incident edges; assignments and geometry changes skip no-ops', () => {
  const state = fixture();
  const id = () => 'unused';
  const removed = applyBulkStationAction(state, ['a', 'b'], { kind: 'delete' }, id);
  assert.deepEqual(removed.stations.map((station) => station.id), ['c']);
  assert.deepEqual(removed.edges, []);
  assert.deepEqual(removed.canvasAnnotations?.phaseFrames[0].stationIds, ['c']);
  assert.deepEqual(removed.canvasAnnotations?.stickyNotes, state.canvasAnnotations?.stickyNotes);
  const assigned = applyBulkStationAction(state, ['a', 'b'], { kind: 'assign', definitionKind: 'skill', definitionId: 'new-skill' }, id);
  assert.ok(assigned.stations[0].skillIds.includes('new-skill'));
  assert.ok(assigned.stations[1].skillIds.includes('new-skill'));
  assert.equal(assigned.stations[2], state.stations[2]);
  assert.equal(applyBulkStationAction(assigned, ['a', 'b'], { kind: 'assign', definitionKind: 'skill', definitionId: 'new-skill' }, id), assigned);
  assert.equal(applyBulkStationAction(state, ['a', 'b'], { kind: 'distribute-x' }, id), state);
  const aligned = applyBulkStationAction(state, ['a', 'b'], { kind: 'align-y' }, id);
  assert.deepEqual(aligned.stations.map((s) => s.y), [10, 10, 30]);
  const distributed = applyBulkStationAction(state, ['a', 'b', 'c'], { kind: 'distribute-x' }, id);
  assert.deepEqual(distributed.stations.map((s) => s.x), [0, 50, 100]);
  assert.equal(commitHistoryChange(createHistoryState(assigned), assigned, 'Assign').past.length, 0);
});
