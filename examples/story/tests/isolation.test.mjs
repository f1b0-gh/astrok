import assert from 'node:assert/strict';
import { appendFile, cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildStory } from '../../../scripts/build-story.mjs';
import { inventory } from '../dist/build/inventory.js';

test('hidden_only_changes_produce_identical_early_editions', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'story-isolation-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const fixtureRoot = join(root, 'input');
  await cp(join(import.meta.dirname, '../fixtures'), fixtureRoot, { recursive: true });
  const out = join(root, 'reader');
  for (const [caseId, early, later, document, downloads] of [
    ['ferry', 'r1', 'r6', 'accounts.md', false],
    ['withdrawal', 'initial', 'deadline', 'review.md', true],
  ]) {
    const options = { caseId, cuts: [early], downloads, out, fixtureRoot };
    const first = await buildStory(options);
    assert.equal(first.has('graph/knowledge.sqlite'), downloads);
    assert.equal(first.has('okf/search.json'), downloads);
    const expanded = await buildStory({ ...options, cuts: [later] });
    assert.notDeepEqual(first, expanded);
    await writeFile(join(out, 'withheld-asset'), 'private');
    assert.notDeepEqual(await inventory(out), first);
    // A changed audience must not keep serving the previous report on failure.
    await assert.rejects(buildStory({ ...options, cuts: [later, early] }), /approval/);
    await assert.rejects(inventory(out), { code: 'ENOENT' });
    await appendFile(join(fixtureRoot, caseId, later, 'knowledge', document), 'PRIVATE_CANARY');
    const second = await buildStory(options);
    assert.deepEqual(second, first);
    for (const path of second.keys()) {
      const bytes = await readFile(join(out, path));
      for (const token of [
        'PRIVATE_CANARY',
        'passenger-list',
        'decision-3',
        'v42',
        'grant gB',
        'public.json',
        'pilot.json',
      ]) {
        assert.equal(bytes.includes(token), false, path + ' exposed ' + token);
      }
    }
    await appendFile(join(fixtureRoot, caseId, early, 'public.json'), ' ');
    await assert.rejects(buildStory(options), /approval/);
    assert.deepEqual(await inventory(out), first);
  }
});

test('a separately approved correction changes only its own source at the same clock', async (t) => {
  const fixtureRoot = await mkdtemp(join(tmpdir(), 'story-correction-'));
  t.after(() => rm(fixtureRoot, { recursive: true, force: true }));
  const original = join(fixtureRoot, 'input/withdrawal/initial');
  const revised = join(fixtureRoot, 'input/withdrawal/initial-v2');
  await cp(join(import.meta.dirname, '../fixtures/withdrawal/initial'), original, {
    recursive: true,
  });
  await cp(original, revised, { recursive: true });
  const report = join(revised, 'public.json');
  const source = join(revised, 'knowledge/review.md');
  await writeFile(
    report,
    (await readFile(report, 'utf8')).replace('"editionId": "initial"', '"editionId": "initial-v2"'),
  );
  await writeFile(
    source,
    (await readFile(source, 'utf8')).replace(
      'A dispatch alone cannot establish that the report changed.',
      'A dispatch records an attempt.',
    ),
  );
  const out = join(fixtureRoot, 'published');
  const files = await buildStory({
    caseId: 'withdrawal',
    cuts: ['initial', 'initial-v2'],
    fixtureRoot: join(fixtureRoot, 'input'),
    out,
  });
  assert.notEqual(files.get('before/okf/review.md'), files.get('after/okf/review.md'));
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /initial · T 09:04:00 · K 09:04:05/);
  assert.match(html, /initial-v2 · T 09:04:00 · K 09:04:05/);
  assert.match(html, /no_committed_write\s*<span>source<\/span>/);
  assert.doesNotMatch(
    await readFile(join(out, 'before/index.html'), 'utf8'),
    /dispatch records an attempt/,
  );
  assert.match(
    await readFile(join(out, 'after/index.html'), 'utf8'),
    /dispatch records an attempt/,
  );
});
