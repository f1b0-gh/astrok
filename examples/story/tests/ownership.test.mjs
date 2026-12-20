import { test } from 'node:test';
import { mkdtempDisposable, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { buildStory } from '../../../scripts/build-story.mjs';

test('publication refuses another directory sharing the name or a replacement at the same path', async () => {
  await using root = await mkdtempDisposable(join(tmpdir(), 'story-owner-'));
  const workspace = join(root.path, 'private');
  const out = join(root.path, 'one/site');
  const other = join(root.path, 'two/site');
  await mkdir(join(root.path, 'one'));
  const options = { caseId: 'ferry', cuts: ['r1'], workspace, out };
  await buildStory(options);
  for (const path of [other, out]) {
    if (path === out) await rename(out, join(root.path, 'one/original'));
    await mkdir(path, { recursive: true });
    const file = join(path, 'notes.txt');
    await writeFile(file, 'retain');
    await assert.rejects(buildStory({ ...options, out: path, cuts: ['invalid'] }), /unmanaged/);
    assert.equal(await readFile(file, 'utf8'), 'retain');
  }
});
