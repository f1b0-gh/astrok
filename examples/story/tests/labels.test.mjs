import test from 'node:test';
import assert from 'node:assert/strict';
import { sharedUtcDay, positionLabel } from '../src/components/labels.ts';

test('cutoffs across midnight or different days preserve both UTC dates', () => {
  const first = {
    kind: 'time',
    branch: 'main',
    effectiveAt: '2026-12-18T23:59:00Z',
    knownAt: '2026-12-19T00:01:00Z',
  };
  const second = { ...first, effectiveAt: '2026-12-19T00:00:00Z' };
  assert.equal(sharedUtcDay([first]), undefined);
  assert.equal(sharedUtcDay([second]), '2026-12-19');
  assert.equal(sharedUtcDay([first, second]), undefined);
  assert.equal(positionLabel(first), 'T 2026-12-18 23:59:00 · K 2026-12-19 00:01:00');
  assert.equal(positionLabel(second, true), 'T 2026-12-19 00:00:00 · K 2026-12-19 00:01:00');
});
