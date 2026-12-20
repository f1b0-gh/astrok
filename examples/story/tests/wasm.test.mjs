import { test } from 'node:test';
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { browserEngine } from '@astrokjs/semantic/browser';
import { nativeEngine } from '@astrokjs/semantic/node';
import { initSync, run_json } from '../.generated/wasm/astrok_semantic.js';
import { cut, binary } from './editions.mjs';

test('native_and_browser_match', async () => {
  const bytes = await readFile(
    new URL('../.generated/wasm/astrok_semantic_bg.wasm', import.meta.url),
  );
  const module = initSync({ module: bytes });
  const wasm = await browserEngine(async () => run_json);
  const native = nativeEngine(binary);
  for (const group of [
    ['r1', 'r3', 'r6'],
    ['initial', 'confirmed', 'deadline'],
  ]) {
    let before;
    for (const name of group) {
      const edition = await cut(name);
      const requests = [
        { op: 'inspect', edition },
        {
          op: 'walk',
          edition,
          query: { layer: 'claims', start: edition.claims[0].id, direction: 'both' },
        },
      ];
      if (before) requests.push({ op: 'compare', before, after: edition });
      for (const request of requests)
        assert.deepEqual(await wasm.run(request), await native.run(request));
      before = edition;
    }
  }
  const edition = await cut('r1');
  const other = await cut('initial');
  for (const bad of [
    '{',
    '{"op":"inspect","op":"inspect"}',
    ...[
      { op: 'inspect', edition: { ...edition, format: 'bad' } },
      { op: 'inspect', edition: { ...edition, anchors: [] } },
      { op: 'inspect', edition: { ...edition, gamma: [{}] } },
      { op: 'compare', before: edition, after: other },
      {
        op: 'compare',
        before: edition,
        after: { ...edition, position: { ...edition.position, revision: 12 } },
      },
      {
        op: 'compare',
        before: edition,
        after: { ...edition, editionId: 'different', position: other.position },
      },
      { op: 'walk', edition, query: { layer: 'claims', start: 'porter', maxDepth: 12 } },
      { op: 'inspect', edition: { ...edition, claims: Array(501).fill(edition.claims[0]) } },
    ].map((r) => JSON.stringify(r)),
  ]) {
    const input = Buffer.from(bad);
    const cli = spawnSync(binary, { input });
    assert.equal(cli.status, 2);
    assert.deepEqual(JSON.parse(new TextDecoder().decode(run_json(input))), JSON.parse(cli.stdout));
  }
  console.log('Engine memory after fixture replay in bytes', module.memory.buffer.byteLength);
  assert.throws(() => module.memory.grow(1025), RangeError);
});
