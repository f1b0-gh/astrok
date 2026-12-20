import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createReader, decodeEdition } from '@astrokjs/semantic';
import { binary, cut } from './editions.mjs';
function injected(fn) {
  return createReader({
    async run(request) {
      return { format: 'astrok-story/1', op: request.op, result: fn(request) };
    },
  });
}
test('injected engine cannot change the approved request before returning it', async () => {
  const reader = injected((request) => {
    request.edition.claims[0].value = 'changed';
    return request.edition;
  });
  await assert.rejects(reader.inspect(await cut('r1')));
});
test('a trace must justify its directed steps, citations and budgets', async () => {
  const edition = await cut('r1');
  const query = {
    layer: 'claims',
    start: 'desertion',
    target: 'porter',
    direction: 'in',
    predicate: 'scene:corroborates',
  };
  const step = {
    from: 'desertion',
    to: 'porter',
    label: 'scene:corroborates',
    edgeId: null,
    stType: null,
    sourceIds: ['porter-account'],
  };
  const trace = {
    nodes: ['desertion', 'porter'],
    steps: [step],
    stopReason: 'found',
    truncated: false,
    cycles: false,
    gaps: edition.claims[0].gaps,
  };
  const send = (overrides, options = {}) =>
    injected(() => ({ ...trace, ...overrides })).walk(edition, { ...query, ...options });
  assert.deepEqual(await send({}), trace);
  for (const bad of [
    { label: 'scene:challenges' },
    { sourceIds: ['case-record'] },
    { sourceIds: [] },
    { to: 'baker' },
  ])
    await assert.rejects(send({ steps: [{ ...step, ...bad }] }));
  for (const bad of [
    { target: 'baker' },
    { direction: 'out' },
    { maxDepth: 0 },
    { maxNodes: 1 },
    { predicate: 'scene:cites' },
  ])
    await assert.rejects(send({}, bad));
});
test('reject non-integer wire syntax before JavaScript can round it', async () => {
  const original = JSON.stringify(await cut('r1'));
  for (const literal of ['1.0', '-0', '1e0', '9007199254740991.1']) {
    const text = original.replace('"revision":1', '"revision":' + literal);
    assert.throws(() => decodeEdition(text));
  }
});
test('Gamma weights use the same compact byte budget in both implementations', async () => {
  const edition = await cut('r1');
  const proof = {
    id: 'citation',
    edgeId: 'g',
    sourcePath: 'accounts.md',
    sourceFragment: null,
    sourceLine: null,
    sourceColumn: null,
    targetFragment: null,
    kind: 'graph_relation',
    detail: 'test',
  };
  edition.gamma = [
    {
      edgeId: 'g',
      source: 'accounts',
      target: 'accounts',
      sourceKind: 'event',
      targetKind: 'event',
      family: 'near',
      relationId: 'semantic:near',
      inverse: 'near',
      contexts: [],
      origin: 'explicit',
      weight: 1,
      confidence: 1,
      evidence: [proof],
    },
  ];
  edition.claims[0].subject += 'x'.repeat(2 ** 20 - Buffer.byteLength(JSON.stringify(edition)));
  const text = JSON.stringify(edition);
  assert.equal(Buffer.byteLength(text), 2 ** 20);
  assert.deepEqual(decodeEdition(text), edition);
  const native = spawnSync(binary, {
    input: '{"op":"inspect","edition":' + text + '}',
    maxBuffer: 2 ** 21,
  });
  assert.equal(native.status, 0);
});
