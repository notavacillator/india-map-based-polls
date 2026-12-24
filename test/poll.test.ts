import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leader, STATES } from '../src/shared/poll.ts';

test('36 regions, unique codes and tiles', () => {
  assert.equal(STATES.length, 36);
  assert.equal(new Set(STATES.map((s) => s.code)).size, 36);
  assert.equal(new Set(STATES.map((s) => `${s.x},${s.y}`)).size, 36);
});
test('leader', () => {
  assert.equal(leader([3, 2]), 0);
  assert.equal(leader([4, 6]), 1);
  assert.equal(leader([5, 5]), 'tie');
  assert.equal(leader([], 0), null);
});
