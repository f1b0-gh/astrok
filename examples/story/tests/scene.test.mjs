import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadSite } from '@astrokjs/okf/site';
import { createReader } from '@astrokjs/semantic';
import { nativeEngine } from '@astrokjs/semantic/node';
import { readActivatedScene } from '../dist/bindings/hosts.js';
import { binary, cut } from './editions.mjs';

const reader = createReader(nativeEngine(binary));
const json = async (url) => JSON.parse(await readFile(url, 'utf8'));

// The host supplies the activated nodes. The example supplies approved source locations
// and questions. A snapshot of the full scene definition must never be used here.
async function inspect(name, rows) {
  const base = new URL('../fixtures/ferry/' + name + '/', import.meta.url);
  const report = await json(new URL('public.json', base));
  const site = await loadSite({
    root: fileURLToPath(new URL('knowledge/', base)),
    strictLinks: true,
  });
  const edition = await reader.inspect(readActivatedScene(rows, report, site));
  assert.deepEqual(edition, await cut(name));
  return edition;
}
test('The ferry case replays public releases and rewind through the native reader', async () => {
  const fixture = await json(
    process.env.ASTROK_SCENE_CAPTURE ??
      new URL('../fixtures/hosts/scene-crossing.json', import.meta.url),
  );
  assert.equal(fixture.synthetic, true);
  const { r1, r3, r6, rewind } = fixture.outputs;
  const first = await inspect('r1', r1);
  const rescue = await inspect('r3', r3);
  const restore = await inspect('r6', r6);
  assert.deepEqual((await reader.compare(first, rescue)).added, ['manifest']);
  assert.deepEqual((await reader.compare(rescue, restore)).added, ['return']);
  assert.deepEqual(await inspect('r1', rewind), first);
  const trace = await reader.walk(restore, {
    layer: 'claims',
    start: 'return',
    predicate: 'scene:cites',
  });
  assert.deepEqual(trace.nodes, ['return', 'manifest']);
  await assert.rejects(inspect('r1', r3));
});

test('reject drift before a captured scene can enter the reader', async () => {
  const { outputs } = await json(new URL('../fixtures/hosts/scene-crossing.json', import.meta.url));
  const { r3 } = outputs;
  for (const change of [
    (rows) => rows.pop(),
    (rows) => rows.reverse(),
    (rows) => (rows[1].revision = 6),
    (rows) => (rows[1].text = 'Changed witness'),
    (rows) => (rows[1].links[0].relation = 'challenges'),
    (rows) => (rows[1].when = 'future trigger'),
    (rows) => (rows[3].kind = 'allegation'),
  ]) {
    const rows = structuredClone(r3);
    change(rows);
    await assert.rejects(inspect('r3', rows), /activated scene/);
  }
});
