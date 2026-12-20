import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { explorer } from '../src/client/explore.ts';
import { cut } from './editions.mjs';

function controlledWorker(t) {
  const calls = [];
  const original = globalThis.Worker;
  globalThis.Worker = class {
    postMessage(data) {
      const query = JSON.parse(data.body).query;
      calls.push({
        query,
        reply: (start = query.start) => {
          const trace = {
            nodes: [start],
            steps: [],
            gaps: [],
            cycles: false,
            stopReason: 'exhausted',
            truncated: false,
          };
          this.onmessage?.({ data: { ...data, body: JSON.stringify(trace), ok: true } });
        },
      });
    }
    terminate() {
      this.onmessage = null;
    }
  };
  const client = explorer();
  t.after(() => {
    client.dispose();
    if (original) globalThis.Worker = original;
    else delete globalThis.Worker;
  });
  return { calls, client };
}
test('rapid filter changes keep one active job and only the latest pending selection', async (t) => {
  const edition = await cut('r3');
  const { calls, client } = controlledWorker(t);
  const walk = (start) => client.walk(edition, { layer: 'claims', start });
  const first = walk('porter');
  await setImmediate();
  const replaced = walk('manifest');
  const latest = walk('baker');
  const results = Promise.allSettled([first, replaced, latest]);
  await setImmediate();
  assert.equal(calls.length, 1);
  calls[0].reply();
  await setImmediate();
  assert.equal(calls.length, 2);
  assert.equal(calls[1].query.start, 'baker');
  calls[1].reply();
  const [old, skipped, final] = await results;
  assert.equal(old.status, 'rejected');
  assert.equal(skipped.status, 'rejected');
  assert.deepEqual(final.value.nodes, ['baker']);
});
test('a structurally valid worker reply from a different edition is discarded', async (t) => {
  const edition = await cut('r1');
  const { calls, client } = controlledWorker(t);
  const read = client.walk(edition, { layer: 'claims', start: 'porter' });
  await setImmediate();
  calls[0].reply('manifest');
  await assert.rejects(read);
});

test('disposing the reader drops both active and waiting requests', async (t) => {
  const edition = await cut('r3');
  const { calls, client } = controlledWorker(t);
  const read = () => client.walk(edition, { layer: 'claims', start: 'porter' });
  const result = Promise.allSettled([read(), read()]);
  await setImmediate();
  client.dispose();
  calls[0].reply();
  assert.deepEqual(
    (await result).map((r) => r.status),
    ['rejected', 'rejected'],
  );
  assert.equal(calls.length, 1);
});
