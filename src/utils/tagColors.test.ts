import test from 'node:test';
import assert from 'node:assert/strict';
import { getTagColorKey, getTagColors } from './tagColors';

test('getTagColorKey deterministically assigns semantic and hashed palettes', () => {
  assert.equal(getTagColorKey('security'), 'rose');
  assert.equal(getTagColorKey('Security'), 'rose');
  assert.equal(getTagColorKey('testing'), 'emerald');
  assert.equal(getTagColorKey('orchestration'), 'violet');
  assert.equal(getTagColorKey('planning'), 'blue');

  const keyA = getTagColorKey('custom-domain-tag');
  const keyB = getTagColorKey('custom-domain-tag');
  assert.equal(keyA, keyB);
});

test('getTagColors includes both light and dark Tailwind utility classes', () => {
  const palette = getTagColors('security');
  assert.ok(palette.chip.includes('dark:'), 'chip classes must include dark mode styles');
  assert.ok(palette.chipActive.includes('dark:'), 'chipActive classes must include dark mode styles');
  assert.ok(palette.inline.includes('dark:'), 'inline classes must include dark mode styles');
});
