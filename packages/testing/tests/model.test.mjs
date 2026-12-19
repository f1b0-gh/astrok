import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { createCommandQueue } from '@astrokjs/runtime';
import {
  identicalRetry,
  singleEffect,
  revoked,
  approvedHits,
  preserved,
  inventory,
} from '@astrokjs/testing';

test('seeded command schedules preserve per-room FIFO and explicit retry bytes', async () => {
  const step = fc.tuple(
    fc.boolean(),
    fc.constantFrom(
      'submit',
      'submit',
      'retry',
      'timeout',
      'accepted',
      'conflict',
      'rejected',
      'dispose',
    ),
  );
  await fc.assert(
    fc.asyncProperty(fc.array(step, { minLength: 18, maxLength: 75 }), async (steps) => {
      const log = [],
        expected = [],
        actual = [];
      let next = 0;
      const lanes = new Map([true, false].map((k) => [k, { queue: [], paused: false }]));
      function mount() {
        return createCommandQueue({
          makeRequestId: () => String(++next),
          encode: (revision, id) => JSON.stringify({ revision, id }),
          capacity: 3,
          transport(scope, bytes, signal) {
            const deferred = Promise.withResolvers();
            log.push({ scope, bytes, signal, ...deferred });
            return deferred.promise;
          },
        });
      }
      let queue = mount();
      function observe(p) {
        const index = expected.length;
        expected.push('pending');
        actual.push('pending');
        p.then(
          (r) => {
            actual[index] = r.status;
          },
          () => {
            actual[index] = 'error';
          },
        );
        return index;
      }
      function dispose() {
        queue.dispose();
        for (const lane of lanes.values()) {
          for (const entry of lane.queue)
            if (expected[entry.index] === 'pending') expected[entry.index] = 'disposed';
          lane.queue.length = 0;
          lane.paused = false;
        }
        for (const req of log.splice(0)) {
          assert(req.signal.aborted);
          req.resolve({ status: 'accepted', value: 1 });
        }
      }
      async function check() {
        await new Promise((resolve) => setImmediate(resolve));
        assert.deepEqual(actual, expected);
        for (const [scope, lane] of lanes) {
          assert.equal(queue.paused(scope), lane.paused);
          const inFlight = log.filter((r) => r.scope === scope);
          const head = lane.queue[0];
          assert.equal(inFlight.length, head && !lane.paused ? 1 : 0);
          if (inFlight.length) identicalRetry(head.bytes, inFlight[0].bytes);
        }
      }
      let serial = 0;
      for (const [scope, op] of steps) {
        const lane = lanes.get(scope);
        if (op === 'submit') {
          const id = String(next + 1);
          const revision = ++serial;
          const index = observe(queue.submit(scope, revision));
          if (lane.paused || lane.queue.length === 3) expected[index] = 'error';
          else
            lane.queue.push({
              index,
              bytes: new TextEncoder().encode(JSON.stringify({ revision, id })),
            });
        } else if (op === 'retry') {
          const index = observe(queue.retry(scope));
          if (!lane.paused) expected[index] = 'error';
          else {
            lane.paused = false;
            lane.queue[0].index = index;
          }
        } else if (op === 'dispose') {
          dispose();
          queue = mount();
        } else if (lane.queue.length && !lane.paused) {
          const [req] = log.splice(
            log.findIndex((r) => r.scope === scope),
            1,
          );
          req.bytes.fill(0);
          if (op === 'timeout') {
            lane.paused = true;
            expected[lane.queue[0].index] = 'uncertain';
            req.reject(new Error('Lost acknowledgement'));
          } else {
            expected[lane.queue.shift().index] = op;
            req.resolve({ status: op, value: 1, error: op });
            if (op !== 'accepted')
              for (const e of lane.queue.splice(0)) expected[e.index] = 'cancelled';
          }
        }
        await check();
      }
      dispose();
      await check();
    }),
    { seed: Number(process.env.FC_SEED ?? 825934), path: process.env.FC_PATH ?? '', numRuns: 100 },
  );
});

test('reviewed property inventory distinguishes test kind, source, implementation and tool drift', () => {
  const article = {
    path: 'guide.md',
    sourceRevision: 'abc',
    properties: ['command.retry-identical'],
    verification: ['fast-check'],
  };
  const check = {
    test: 'model.test.mjs',
    revision: 'def',
    tool: 'fast-check',
    toolVersion: '5.0.1',
    kind: 'generated',
    scope: 'queue',
  };
  const registry = new Map([['command.retry-identical', [check]]]);
  const pass = {
    ...check,
    article: article.path,
    sourceRevision: 'abc',
    property: article.properties[0],
    implementation: 'ghi',
    result: 'passed',
    trace: 'private',
  };
  const read = (...records) => inventory([article], registry, 'ghi', records)[0];
  assert.equal(read().result, 'untested');
  assert.equal(read(pass).result, 'passed');
  assert(!('trace' in read(pass)));
  assert.equal(read(pass, { ...pass, result: 'failed' }).result, 'failed');
  for (const field of ['implementation', 'revision', 'sourceRevision', 'toolVersion', 'scope'])
    assert.equal(read({ ...pass, [field]: 'old' }).result, 'stale');
  assert.equal(read({ ...pass, kind: 'proof' }).result, 'untested');
  for (const fields of [
    { properties: ['../unsafe'] },
    { verification: ['other'] },
    { properties: 'a' },
  ])
    assert.throws(() => inventory([{ ...article, ...fields }], registry, 'ghi', []), /guide.md/);
});

test('known duplicate save, grant resurrection and changed draft are detected', () => {
  assert.throws(() => singleEffect(0, 2, 2), /exactly-once/);
  assert.throws(() => revoked(true, false), /revoked/);
  assert.throws(() => revoked(false, true), /revoked/);
  const initial = { revision: 1, draft: 'a', writes: 0 };
  assert.throws(() => preserved(initial, { ...initial, draft: 'b' }), /preserved/);
  assert.throws(
    () => approvedHits('https://fixture.invalid/app/', ['/other/'], ['/other/']),
    /approved/,
  );
  singleEffect(0, 1, 1);
  revoked(false, false);
});
