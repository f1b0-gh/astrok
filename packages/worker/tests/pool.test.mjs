import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as fc from 'fast-check';
import { createWorkerPool, taskHandler } from '@astrokjs/worker';
import { knowledgeHandler } from '@astrokjs/worker/knowledge';
import { inspectTables, isAtkaTable } from '@astrokjs/worker/spec';
import { setTimeout as delay } from 'node:timers/promises';

const text = (v) => typeof v === 'string';
const task = { name: 'editor', input: text, output: text };
const tick = () => new Promise((resolve) => queueMicrotask(resolve));
function fixture(options = {}) {
  const sends = [];
  let live = 0;
  const pool = createWorkerPool(task, {
    spawn() {
      live++;
      return {
        terminate() {
          live--;
        },
        postMessage(request) {
          const receive = this.onmessage;
          sends.push({
            request,
            crash: this.onmessageerror,
            reply: (result = {}) => receive({ data: { ...request, ok: true, ...result } }),
          });
        },
      };
    },
    ...options,
  });
  return { pool, sends, count: () => live };
}
test('protocol validates both ways and isolates handler errors', async () => {
  const handle = taskHandler(task, (v) => v.toUpperCase());
  await assert.rejects(handle({ task: 'other' }), { code: 'invalid' });
  const r = { task: 'editor', priority: 'interactive', id: 1, revision: 0, body: '"hello"' };
  assert.deepEqual(await handle(r), { ...r, ok: true, body: '"HELLO"' });
  assert.equal((await handle({ ...r, body: '5' })).ok, false);
  const source = JSON.stringify([
    { id: 'first', title: 'Hello', url: '/first/', summary: '', text: '' },
  ]);
  const search = knowledgeHandler();
  assert.equal(
    (await search({ ...r, task: 'okf.search', body: JSON.stringify({ source, query: 'hell' }) }))
      .body,
    '["first"]',
  );
  for (const bad of [
    { revision: 3 },
    { id: -1 },
    { priority: 'slow' },
    { task: 'other' },
    { body: '5' },
    { ok: 42 },
  ]) {
    const { pool, sends } = fixture();
    const pending = pool.request('x', { revision: 1 });
    await tick();
    sends[0].reply(bad);
    await assert.rejects(pending, { code: 'invalid' });
    assert.equal(pool.stats.workers, 0);
  }
});
test('deferred background batches stay bounded and let interactive reads through', async () => {
  const { pool, sends, count } = fixture({ capacity: 2 });
  pool.pauseBackground(true);
  const batch = pool.request('batch', { scope: {}, revision: 1, priority: 'background' });
  await tick();
  assert.equal(count(), 0);
  const edit = pool.request('editor', { revision: 2 });
  await tick();
  sends[0].reply();
  assert.equal(await edit, 'editor');
  await tick();
  assert.equal(sends.length, 1);
  pool.pauseBackground(false);
  await tick();
  sends[1].reply();
  assert.equal(await batch, 'batch');
  pool.dispose();
});
test('idle release, budgets, failure to spawn, priority and timeout', async () => {
  const { pool, sends, count } = fixture({ maxBytes: 7, idleMs: 3 });
  assert.equal(count(), 0);
  await assert.rejects(pool.request('😀😀', { revision: 0 }), { code: 'capacity' });
  const first = pool.request('a', { revision: 1, scope: {}, priority: 'background' });
  const second = pool.request('b', { revision: 1, scope: {} });
  await assert.rejects(pool.request('c', { revision: 1 }), { code: 'capacity' });
  sends[0].reply();
  assert.equal(await second, 'b');
  sends[1].reply();
  assert.equal(await first, 'a');
  await delay(12);
  assert.equal(count(), 0);
  const unavailable = fixture({
    spawn() {
      throw Error('blocked');
    },
  });
  await assert.rejects(unavailable.pool.request('a', { revision: 1 }), { code: 'worker' });
  const hung = fixture({ timeoutMs: 3 });
  await assert.rejects(hung.pool.request('a', { revision: 1 }), { code: 'timeout' });
  assert.equal(hung.count(), 0);
});
test('generated edits, aborts, reordered replies, crashes and remounts settle exactly once', async () => {
  const action = fc.tuple(
    fc.constantFrom('edit', 'edit', 'edit', 'abort', 'crash', 'complete', 'late', 'remount'),
    fc.integer({ min: 0, max: 3 }),
  );
  await fc.assert(
    fc.asyncProperty(fc.array(action, { minLength: 15, maxLength: 80 }), async (steps) => {
      const scopes = [{}, {}, {}, {}];
      let f = fixture({ concurrency: 2, capacity: 3 });
      const active = new Map(),
        outcomes = [],
        expected = [],
        late = [];
      let id = 0;
      function end(k, status) {
        const j = active.get(k);
        if (!j) return;
        expected[j.id] = status;
        active.delete(k);
      }
      async function check() {
        await tick();
        await tick();
        assert.deepEqual([...outcomes], [...expected]);
        assert.equal(f.pool.stats.pending, active.size);
        assert.equal(f.count(), f.pool.stats.workers);
        assert(f.count() <= 2);
        assert.equal(
          f.pool.stats.bytes,
          [...active.values()].reduce((n, j) => n + JSON.stringify(String(j.id)).length, 0),
        );
      }
      async function close() {
        for (const k of active.keys()) end(k, 'disposed');
        f.pool.dispose();
        late.push(...f.sends);
        await check();
        assert.equal(f.count(), 0);
      }
      for (const [op, k] of steps) {
        const j = active.get(k);
        if (op === 'edit') {
          const controller = new AbortController();
          const seq = ++id;
          end(k, 'stale');
          if (active.size >= 3) expected[seq] = 'capacity';
          else active.set(k, { id: seq, controller });
          const p = f.pool.request(String(seq), {
            scope: scopes[k],
            revision: seq,
            signal: controller.signal,
          });
          p.then(
            (value) => {
              outcomes[seq] = value;
            },
            (error) => {
              outcomes[seq] = error.code;
            },
          );
        } else if (op === 'abort' && j) {
          j.controller.abort();
          end(k, 'cancelled');
        } else if (op === 'remount') {
          await close();
          f = fixture({ concurrency: 2, capacity: 3 });
        } else if (op === 'late') {
          late.at(-1)?.reply();
        } else if (j) {
          const sent = f.sends.find((s) => s.request.revision === j.id);
          if (sent) {
            if (op === 'complete') {
              sent.reply();
              end(k, String(j.id));
            } else {
              sent.crash();
              end(k, 'worker');
            }
            late.push(sent);
          }
        }
        await check();
      }
      await close();
    }),
    { seed: Number(process.env.FC_SEED ?? 98191), path: process.env.FC_PATH ?? '', numRuns: 120 },
  );
});
test('marked examples expose provisional diagnostics with source lines', () => {
  const source = [
    'marker',
    '| id | input/x | expect/y |',
    '| --- | --- | --- |',
    '| add.one | 1 | 2 |',
    '| add.one | 2 | bad |',
    '| missing |',
    '',
  ].join('\n');
  const result = inspectTables(source, [
    { header: '{"operation":"add","category":"success","targets":{"web":"add"}}', line: 1, end: 1 },
  ]);
  assert.deepEqual(result.cases, [{ id: 'add.one', line: 4 }]);
  assert.deepEqual(
    result.diagnostics.map((d) => d.line),
    [5, 5, 6],
  );
  assert.equal(inspectTables(source, []).cases.length, 0);
});

import { createLinkIndex } from '@astrokjs/worker/links';
test('incremental links match a fresh directed graph after replacements, deletions and reinsertion', () => {
  const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
  const node = fc.constantFrom(...ids);
  fc.assert(
    fc.property(
      fc.array(fc.tuple(node, fc.option(fc.array(node, { maxLength: 8 }), { nil: undefined })), {
        minLength: 20,
        maxLength: 80,
      }),
      (steps) => {
        const links = createLinkIndex();
        const docs = new Map();
        for (const [revision, [id, targets]] of steps.entries()) {
          links.apply(revision, [{ id, targets }]);
          if (targets) docs.set(id, targets);
          else docs.delete(id);
          for (const key of ids) {
            const live = ids.filter((k) => docs.has(k));
            assert.deepEqual(
              links.neighbors(key),
              live.filter((k) => docs.get(key)?.includes(k)),
            );
            assert.deepEqual(
              links.neighbors(key, 'in'),
              live.filter((k) => docs.has(key) && docs.get(k).includes(key)),
            );
          }
        }
        assert.throws(() => links.apply(links.revision, []), /revision/);
        assert.throws(
          () => links.apply(links.revision + 1, [{ id: 'a' }, { id: 'a', targets: [] }]),
          /edit/,
        );
      },
    ),
    { seed: 5071, numRuns: 100 },
  );
});

test('only Atka table markers select example tables', () => {
  assert.equal(isAtkaTable('atka-table'), true);
  for (const name of ['lo-spec-table', 'atka', 'atka-table-extra', '', null, undefined])
    assert.equal(isAtkaTable(name), false);
});
