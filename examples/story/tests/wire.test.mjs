import { test } from 'node:test';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeEdition } from '@astrokjs/semantic';
import { binary, cut } from './editions.mjs';

function parity(text, valid) {
  const input = Buffer.from('{"op":"inspect","edition":' + text + '}');
  const native = spawnSync(binary, { input, maxBuffer: 2 ** 21 });
  assert.equal(native.status, valid ? 0 : 2, native.stdout.toString().slice(0, 200));
  const response = JSON.parse(native.stdout);
  if (valid) assert.deepEqual(decodeEdition(text), response.result);
  else {
    assert.throws(() => decodeEdition(text));
    assert.ok(response.error && !response.result);
  }
}

test('reject invalid wire bytes identically before object normalization', async () => {
  for (const name of ['r1', 'initial']) {
    const bytes = await readFile(new URL('../fixtures/wire/' + name + '.json', import.meta.url));
    const value = decodeEdition(bytes);
    assert.deepEqual(value, await cut(name));
    parity(bytes.toString(), true);
    const text = JSON.stringify(value);
    parity(text.replace('"scope":{', '"scope":{"\\u0073pace":"wrong",'), false);
    parity(text.replace('"order":0', '"order":0,"order":0'), false);
    parity(text.replace('"caseId":', '"extra":1,"caseId":'), false);
    parity(text.replace('"astrok-story/1"', '"astrok-story/2"'), false);
  }
  assert.throws(() => decodeEdition(Uint8Array.of(255)));
});
test('admission checks bounds and prior targets without truncating', async () => {
  const v = await cut('r1');
  const raw = JSON.stringify(v);
  parity(raw.slice(0, -1).padEnd(2 ** 20 - 1) + '}', true);
  parity(raw.slice(0, -1).padEnd(2 ** 20) + '}', false);
  for (const [key, n] of [
    ['excerpt', 8192],
    ['documentId', 128],
  ]) {
    const source = v.sources[0];
    const orig = source[key];
    source[key] = 'é'.repeat(n / 2);
    parity(JSON.stringify(v), true);
    source[key] += 'z';
    parity(JSON.stringify(v), false);
    source[key] = orig;
  }
  const [a, b] = v.claims;
  [a.order, b.order] = [b.order, a.order];
  parity(JSON.stringify(v), false);
  v.priorPredicates = [];
  parity(JSON.stringify(v), true);
  v.links.push(v.links[1]);
  parity(JSON.stringify(v), false);
});
test('hypothesis_is_not_a_witness', async () => {
  const base = await cut('initial');
  for (const change of [
    (gap) => gap.explanations[0].support.push(gap.observations[0].id),
    (gap) => gap.observations[0].wouldChallenge.push(gap.observations[0].wouldSupport[0]),
    (gap) => gap.explanations.push(gap.explanations[0]),
    (gap) => gap.observations[0].wouldChallenge.push('elsewhere'),
    (gap) =>
      (gap.observations = Array.from({ length: 9 }, (_, i) => ({
        ...gap.observations[0],
        id: 'o' + i,
      }))),
  ]) {
    const edition = structuredClone(base);
    change(edition.claims[1].gaps[0]);
    parity(JSON.stringify(edition), false);
  }
  base.position.knownAt = '2026-02-29T10:00:00Z';
  parity(JSON.stringify(base), false);
});
