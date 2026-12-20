import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { loadSite } from '@astrokjs/okf/site';

const fixtures = join(import.meta.dirname, '..', 'fixtures');

async function loadCut(caseId, editionId, excluded) {
  const directory = join(fixtures, caseId, editionId);
  const root = join(directory, 'knowledge');
  const site = await loadSite({ root, strictLinks: true });
  assert.deepEqual(site.bundle.warnings, []);
  const report = JSON.parse(await readFile(join(directory, 'public.json'), 'utf8'));
  assert.equal(report.scope.caseId, caseId);
  assert.equal(report.editionId, editionId);
  assert.equal(report.synthetic, true);
  assert.deepEqual((await readdir(directory)).sort(), ['knowledge', 'public.json']);
  const concept = caseId === 'ferry' ? 'accounts.md' : 'review.md';
  assert.deepEqual((await readdir(root)).sort(), [concept, 'index.md'].sort());
  assert.deepEqual([...site.raw.keys()].sort(), [concept, 'index.md', 'manifest.json'].sort());
  const content = [JSON.stringify(report), ...site.raw.values()].join('\n');
  assert.doesNotMatch(content, /story-graph|\$case|trigger|snapshot|checks\.jsonl|results\//i);
  if (excluded) assert.doesNotMatch(content, excluded);
  return report;
}

test('six_views_are_independent', async () => {
  const ferry = [
    await loadCut(
      'ferry',
      'r1',
      /passenger-list|(?<!okf-site-)manifest|decision-[36]|rescue|return|restore|r[36]/i,
    ),
    await loadCut('ferry', 'r3', /decision-6|return|restore|r6/i),
    await loadCut('ferry', 'r6'),
  ];
  assert.deepEqual(
    ferry.map((report) => report.position.revision),
    [1, 3, 6],
  );
  assert.deepEqual(
    ferry.map((report) => report.scenes.length),
    [3, 4, 5],
  );
  assert.deepEqual(
    ferry.map((report) => report.scenes.flatMap((scene) => scene.links).length),
    [3, 6, 9],
  );
  const withdrawal = [
    await loadCut('withdrawal', 'initial', /09:12|v42|confirmed|09:05:30|satisfied|gB\b/i),
    await loadCut('withdrawal', 'confirmed', /09:05:30|satisfied|gB\b/i),
    await loadCut('withdrawal', 'deadline'),
  ];
  const expected = JSON.parse(await readFile(join(fixtures, 'expected.json'), 'utf8'));
  for (const { editionId, findings, position } of withdrawal) {
    const { effectiveAt, knownAt, values } = expected.withdrawal[editionId];
    assert.deepEqual(position, { kind: 'time', branch: 'main', effectiveAt, knownAt });
    assert.deepEqual(
      findings.map(({ id }) => id),
      expected.questions,
    );
    assert.deepEqual(
      findings.map(({ value }) => value),
      values,
    );
  }
});
