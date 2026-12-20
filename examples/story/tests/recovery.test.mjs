import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadSite } from '@astrokjs/okf/site';
import { readReport } from '../dist/bindings/hosts.js';
import { digest } from '../dist/build/inventory.js';
import { publish, restore } from '../dist/bindings/recovery.js';

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'astrok-recovery-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function release(cut) {
  const dir = join(import.meta.dirname, '../fixtures/ferry', cut);
  const site = await loadSite({ root: join(dir, 'knowledge'), strictLinks: true });
  const report = JSON.parse(await readFile(join(dir, 'public.json'), 'utf8'));
  const edition = readReport(report, site);
  const files = new Map([['story.json', Buffer.from(JSON.stringify(edition))]]);
  for (const { path, source } of site.bundle.documents)
    files.set('knowledge/' + path, Buffer.from(source));
  const approval = {
    scope: edition.scope,
    editionId: cut,
    position: edition.position,
    sourceRevision: 'review-' + cut,
    hostBuild: 'test-host/1',
    renderer: 'story-astro/1',
    files: Object.fromEntries(
      [...files].map(([name, data]) => [name, { size: data.length, digest: digest(data) }]),
    ),
  };
  return { files, approval };
}

test('offline replay requires the exact approved objects and audience', async (t) => {
  const root = await fixture(t);
  const { files, approval } = await release('r1');
  const id = await publish(root, approval, files, null);
  assert.deepEqual(await restore(root, approval), files);
  const other = { ...approval, scope: { ...approval.scope, audience: 'other' } };
  await assert.rejects(restore(root, other));
  await assert.rejects(publish(root, other, files, id), /Unapproved/);
  await assert.rejects(
    publish(root, approval, new Map([...files, ['.git/config', Buffer.from('x')]]), id),
  );
  const story = files.get('story.json');
  const object = join(root, id, digest(story));
  await writeFile(object, Buffer.alloc(story.length));
  await assert.rejects(restore(root, approval));
  await rm(object);
  await assert.rejects(restore(root, approval));
});

test('an interrupted copy or stale update preserves the complete current release', async (t) => {
  const root = await fixture(t);
  const first = await release('r1');
  const next = await release('r3');
  const id = await publish(root, first.approval, first.files, null);
  const interrupted = new Map(next.files);
  interrupted.set('story.json', Buffer.alloc(next.files.get('story.json').length));
  await assert.rejects(publish(root, next.approval, interrupted, id));
  assert.equal(await readFile(join(root, 'current'), 'utf8'), id);
  const incomplete = new Map(next.files);
  incomplete.delete('knowledge/index.md');
  await assert.rejects(publish(root, next.approval, incomplete, id));
  assert.deepEqual(await restore(root, first.approval), first.files);
  await assert.rejects(publish(root, next.approval, next.files, null));
  assert.deepEqual(await restore(root, first.approval), first.files);
  const current = await publish(root, next.approval, next.files, id);
  assert.notEqual(current, id);
  await assert.rejects(publish(root, first.approval, first.files, id));
  assert.deepEqual(await restore(root, next.approval), next.files);
  const changed = new Map(next.files);
  changed.set('knowledge/index.md', Buffer.from('changed'));
  await assert.rejects(publish(root, next.approval, changed, current));
});

test('an authorized retry can reuse a sealed release without replacing any object', async (t) => {
  const root = await fixture(t);
  const { approval, files } = await release('r1');
  const id = await publish(root, approval, files, null);
  await rm(join(root, 'current'));
  assert.equal(await publish(root, approval, files, null), id);
  const data = await restore(root, approval);
  assert.deepEqual(data, files);
});
