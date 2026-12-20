import assert from 'node:assert/strict';
import { appendFile, cp, mkdir, mkdtemp, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadSite } from '@astrokjs/okf/site';
import { prepare } from '../dist/build/stage.js';
import { siteOptions } from '../dist/build/policy.js';
import { reserve, exportLimit } from '../dist/build/inventory.js';

const fixtures = join(import.meta.dirname, '../fixtures');

async function selection(t) {
  const fixtureRoot = await mkdtemp(join(tmpdir(), 'story-approval-'));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const workspace = join(fixtureRoot, 'stage');
  await mkdir(workspace);
  await cp(join(fixtures, 'ferry'), join(fixtureRoot, 'ferry'), { recursive: true });
  return { caseId: 'ferry', cuts: ['r1', 'r3'], fixtureRoot, workspace };
}

test('editing_after_approval_blocks_every_output', async (t) => {
  const options = await selection(t);
  const root = join(options.fixtureRoot, 'ferry/r3/knowledge');
  const source = join(root, 'accounts.md');
  for (const cuts of [
    ['r3', 'r1'],
    ['r1', 'r3', 'r6'],
    ['r1', '../r6'],
    ['r1', 'r1'],
  ]) {
    await assert.rejects(prepare({ ...options, cuts }), /approval/);
  }
  await writeFile(join(root, 'other.png'), 'private');
  await assert.rejects(prepare(options), /approval/);
  await rm(join(root, 'other.png'));
  await appendFile(source, ' ');
  await assert.rejects(prepare(options), /approval/);
  await rm(source);
  await symlink(join(fixtures, 'ferry/r3/knowledge/accounts.md'), source);
  await assert.rejects(prepare(options), /approval/);
  assert.deepEqual(await readdir(options.workspace), []);
});

test('policy mutations cannot redact raw Markdown', async (t) => {
  const { fixtureRoot } = await selection(t);
  const site = await loadSite({
    root: join(fixtureRoot, 'ferry/r1/knowledge'),
    policy(bundle) {
      bundle.documents.length = 0;
    },
  });
  assert.equal(site.raw.has('accounts.md'), true);
});

test('source substitution cannot affect the private snapshot and later validation rejects drift', async (t) => {
  const options = await selection(t);
  const staged = await prepare(options);
  t.after(() => staged.dispose());
  const view = staged.views[0];
  await appendFile(join(options.fixtureRoot, 'ferry/r1/knowledge/accounts.md'), 'withheld');
  const site = await loadSite(siteOptions(view));
  assert.doesNotMatch(site.raw.get('accounts.md'), /withheld/);
  await appendFile(join(view.root, 'accounts.md'), 'withheld');
  await assert.rejects(loadSite(siteOptions(view)), /approval/);
});

test('storage charges staged and retained bytes together', () => {
  assert.equal(reserve(1, exportLimit - 1), exportLimit);
  for (const size of [exportLimit, Infinity, NaN, -1]) assert.throws(() => reserve(1, size));
});
