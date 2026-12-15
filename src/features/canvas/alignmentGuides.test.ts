import test from 'node:test';
import assert from 'node:assert/strict';
import { computeAlignmentSnap } from './alignmentGuides';

test('snaps moving card left/top edges to nearby station and returns guide lines', () => {
  const moving = { id: 'm', x: 103, y: 196, width: 236, height: 200 };
  const others = [
    { id: 'a', x: 100, y: 40, width: 236, height: 120 },
    { id: 'b', x: 420, y: 200, width: 236, height: 180 },
  ];

  const snapped = computeAlignmentSnap(moving, others, 6);
  assert.equal(snapped.x, 100);
  assert.equal(snapped.y, 200);
  assert.equal(snapped.guides.length, 2);

  const vertical = snapped.guides.find((g) => g.orientation === 'vertical');
  const horizontal = snapped.guides.find((g) => g.orientation === 'horizontal');
  assert.ok(vertical);
  assert.ok(horizontal);
  assert.equal(vertical.position, 100);
  assert.equal(horizontal.position, 200);
});

test('does not snap when distance exceeds threshold', () => {
  const moving = { id: 'm', x: 150, y: 310, width: 236, height: 180 };
  const others = [{ id: 'a', x: 100, y: 40, width: 236, height: 120 }];

  const snapped = computeAlignmentSnap(moving, others, 6);
  assert.equal(snapped.x, 150);
  assert.equal(snapped.y, 310);
  assert.equal(snapped.guides.length, 0);
});

test('snaps center-x alignment between differently sized cards', () => {
  // other centerX = 100 + 300/2 = 250; moving width = 200 -> centerX = 154 + 100 = 254 (within 6px)
  const moving = { id: 'm', x: 154, y: 320, width: 200, height: 140 };
  const others = [{ id: 'a', x: 100, y: 40, width: 300, height: 140 }];

  const snapped = computeAlignmentSnap(moving, others, 6);
  assert.equal(snapped.x, 150);
  assert.equal(snapped.guides.length, 1);
  assert.equal(snapped.guides[0].orientation, 'vertical');
  assert.equal(snapped.guides[0].position, 250);
});
