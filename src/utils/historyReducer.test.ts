import test from 'node:test';
import assert from 'node:assert/strict';
import {
  beginHistoryTransaction,
  canRedo,
  canUndo,
  commitHistoryChange,
  createHistoryState,
  endHistoryTransaction,
  getNextRedoLabel,
  getNextUndoLabel,
  redoHistory,
  undoHistory,
  updateHistoryTransaction,
} from './historyReducer';

test('commitHistoryChange, undoHistory, and redoHistory maintain labeled snapshots cleanly', () => {
  let h = createHistoryState({ count: 0 });
  assert.equal(canUndo(h), false);
  assert.equal(canRedo(h), false);

  h = commitHistoryChange(h, { count: 1 }, 'Add station');
  h = commitHistoryChange(h, { count: 2 }, 'Connect edge');
  assert.equal(canUndo(h), true);
  assert.equal(getNextUndoLabel(h), 'Connect edge');

  const u1 = undoHistory(h);
  assert.equal(u1.undoneLabel, 'Connect edge');
  assert.equal(u1.history.present.count, 1);
  assert.equal(canRedo(u1.history), true);
  assert.equal(getNextRedoLabel(u1.history), 'Connect edge');

  const r1 = redoHistory(u1.history);
  assert.equal(r1.redoneLabel, 'Connect edge');
  assert.equal(r1.history.present.count, 2);

  // Branching from an undone state clears future
  const u2 = undoHistory(r1.history).history;
  const branched = commitHistoryChange(u2, { count: 99 }, 'Edit station');
  assert.equal(canRedo(branched), false);
  assert.equal(branched.present.count, 99);
});

test('coalesced drag transaction commits multiple pointer frames as a single undo step', () => {
  let h = createHistoryState({ x: 10, y: 20 });

  h = beginHistoryTransaction(h, 'Move station');
  h = updateHistoryTransaction(h, { x: 15, y: 25 });
  h = updateHistoryTransaction(h, { x: 40, y: 60 });
  h = updateHistoryTransaction(h, { x: 120, y: 180 });
  assert.equal(h.past.length, 0);
  assert.deepEqual(h.present, { x: 120, y: 180 });

  h = endHistoryTransaction(h);
  assert.equal(h.past.length, 1);
  assert.equal(getNextUndoLabel(h), 'Move station');

  const undone = undoHistory(h);
  assert.deepEqual(undone.history.present, { x: 10, y: 20 });
});

test('no-op transaction does not push an empty history entry and maxDepth trims oldest entries', () => {
  let h = createHistoryState(0);
  h = beginHistoryTransaction(h, 'Move station');
  h = endHistoryTransaction(h);
  assert.equal(h.past.length, 0);

  for (let i = 1; i <= 10; i += 1) {
    h = commitHistoryChange(h, i, `Step ${i}`, 5);
  }
  assert.equal(h.past.length, 5);
  assert.equal(h.present, 10);
  assert.equal(h.past[0].state, 5);
});
