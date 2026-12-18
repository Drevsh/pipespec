import test from 'node:test';
import assert from 'node:assert/strict';
import type { CanvasAnnotations, CanvasStation } from '../types/pipeline.ts';
import { getCanvasPhaseFrameBounds } from '../features/canvas/CanvasAnnotationsLayer.tsx';
import {
  addStationsToCanvasPhaseFrame,
  createCanvasPhaseFrame,
  createCanvasStickyNote,
  normalizeCanvasAnnotations,
  pruneCanvasAnnotations,
  removeStationsFromCanvasPhaseFrame,
} from './canvasAnnotations.ts';

const stations: CanvasStation[] = [
  { id: 'a', definitionId: 'a', label: 'A', x: 100, y: 80, agentIds: [], skillIds: [] },
  { id: 'b', definitionId: 'b', label: 'B', x: 400, y: 160, agentIds: [], skillIds: [] },
];

test('phase frames only retain unique existing station memberships', () => {
  const annotations = normalizeCanvasAnnotations({
    phaseFrames: [
      { id: 'phase-1', label: '  Build  ', stationIds: ['a', 'missing', 'a', 'b'] },
      { id: 'phase-1', label: 'Duplicate', stationIds: ['a'] },
      { id: 'empty', label: 'Empty', stationIds: ['missing'] },
    ],
    stickyNotes: [
      { id: 'note-1', text: 'Design note', x: 12.4, y: -4.7 },
      { id: 'blank', text: '  ', x: 0, y: 0 },
      { id: 'bad-position', text: 'No position', x: Number.NaN, y: 0 },
    ],
  }, stations);

  assert.deepEqual(annotations.phaseFrames, [
    { id: 'phase-1', label: 'Build', stationIds: ['a', 'b'] },
  ]);
  assert.deepEqual(annotations.stickyNotes, [
    { id: 'note-1', text: 'Design note', x: 12, y: -5 },
  ]);
});

test('new frames deduplicate selected stations and reject an empty selection', () => {
  const frame = createCanvasPhaseFrame(['a', 'a', 'missing'], stations);
  assert.ok(frame);
  assert.equal(frame.label, 'New phase');
  assert.deepEqual(frame.stationIds, ['a']);
  assert.equal(createCanvasPhaseFrame(['missing'], stations), null);
});

test('sticky notes start with editable text at rounded canvas coordinates', () => {
  const note = createCanvasStickyNote(20.6, -8.2);
  assert.equal(note.text, 'New note');
  assert.deepEqual({ x: note.x, y: note.y }, { x: 21, y: -8 });
});

test('adding stations preserves phase membership and bounds follow member stations', () => {
  const annotations: CanvasAnnotations = {
    phaseFrames: [{ id: 'phase', label: 'Build', stationIds: ['a'] }],
    stickyNotes: [],
  };
  const updated = addStationsToCanvasPhaseFrame(annotations, 'phase', ['b', 'missing'], stations);
  assert.deepEqual(updated.phaseFrames[0].stationIds, ['a', 'b']);
  assert.deepEqual(annotations.phaseFrames[0].stationIds, ['a']);

  assert.deepEqual(
    getCanvasPhaseFrameBounds(
      updated.phaseFrames[0],
      new Map(stations.map((station) => [station.id, station])),
      { a: 100, b: 100 },
    ),
    { x: 76, y: 32, width: 584, height: 252 },
  );
});

test('deleting a station prunes empty phase frames but keeps sticky notes', () => {
  const annotations: CanvasAnnotations = {
    phaseFrames: [{ id: 'phase', label: 'Build', stationIds: ['a'] }],
    stickyNotes: [{ id: 'note', text: 'Keep me', x: 0, y: 0 }],
  };
  assert.deepEqual(pruneCanvasAnnotations(annotations, []), {
    phaseFrames: [],
    stickyNotes: [{ id: 'note', text: 'Keep me', x: 0, y: 0 }],
  });

  test('removing the final selected station removes its now-empty frame only', () => {
    const annotations: CanvasAnnotations = {
      phaseFrames: [{ id: 'phase', label: 'Build', stationIds: ['a'] }],
      stickyNotes: [{ id: 'note', text: 'Keep me', x: 0, y: 0 }],
    };
    assert.deepEqual(
      removeStationsFromCanvasPhaseFrame(annotations, 'phase', ['a']),
      { phaseFrames: [], stickyNotes: annotations.stickyNotes },
    );
    assert.deepEqual(annotations.phaseFrames[0].stationIds, ['a']);
  });
});
