import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createReader } from '@astrokjs/semantic';
import { nativeEngine } from '@astrokjs/semantic/node';
import { cut, binary } from './editions.mjs';

const reader = createReader(nativeEngine(binary));
test('compare the two clocks independently and follow the receipt', async () => {
  const [initial, confirmed, deadline] = await Promise.all(
    ['initial', 'confirmed', 'deadline'].map(cut),
  );
  assert.deepEqual(await reader.inspect(initial), initial);
  const change = await reader.compare(initial, confirmed);
  assert.deepEqual(change.axes, ['knownAt']);
  assert.deepEqual(
    change.changed.map((c) => c.id),
    ['no_committed_write'],
  );
  assert.ok(change.changed[0].fields.includes('gapState'));
  const due = await reader.compare(confirmed, deadline);
  assert.deepEqual(due.axes, ['effectiveAt']);
  assert.deepEqual(
    due.changed.map((c) => c.id),
    ['publication_due'],
  );
  await assert.rejects(
    reader.compare(initial, { ...confirmed, scope: { ...confirmed.scope, audience: 'other' } }),
    /ScopeMismatch/,
  );
});
test('preserve conflicting witnesses, reject missing targets, and rewind', async () => {
  const [r1, r3, r6] = await Promise.all(['r1', 'r3', 'r6'].map(cut));
  const trace = await reader.walk(r3, {
    layer: 'claims',
    start: 'desertion',
    direction: 'in',
    predicate: 'scene:challenges',
  });
  assert.deepEqual(
    trace.steps.map((s) => s.to),
    ['baker', 'manifest'],
  );
  assert.deepEqual((await reader.compare(r6, r1)).removed, ['manifest', 'return']);
  await assert.rejects(
    reader.walk(r1, { layer: 'claims', start: 'manifest' }),
    /UnavailableTarget/,
  );
  assert.deepEqual(await reader.inspect(r1), r1);
});
test('invalid engines cannot supply a different operation, malformed result or extra claim', async () => {
  const edition = await cut('r1');
  for (const response of [
    { op: 'compare', result: edition },
    { op: 'inspect', result: { ...edition, unexpected: true } },
    { op: 'inspect', result: await cut('r3') },
  ]) {
    const bad = createReader({
      async run() {
        return { format: 'astrok-story/1', ...response };
      },
    });
    await assert.rejects(bad.inspect(edition));
  }
});
