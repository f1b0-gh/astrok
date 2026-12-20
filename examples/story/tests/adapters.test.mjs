import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { loadSite } from '@astrokjs/okf/site';
import { parseEdition } from '@astrokjs/semantic';
import { readReport } from '../dist/bindings/hosts.js';
import { fromScene } from '../dist/bindings/scene.js';
import { fromAudit } from '../dist/bindings/audit.js';

const fixtures = join(import.meta.dirname, '..', 'fixtures');
const expected = JSON.parse(await readFile(join(fixtures, 'expected.json'), 'utf8'));
const prior = ['scene:cites', 'scene:corroborates', 'scene:challenges', 'scene:qualifies'];

async function load(id) {
  const directory = join(fixtures, id.startsWith('r') ? 'ferry' : 'withdrawal', id);
  const site = await loadSite({ root: join(directory, 'knowledge'), strictLinks: true });
  const report = JSON.parse(await readFile(join(directory, 'public.json'), 'utf8'));
  return { report, site };
}

async function view(id) {
  const { report, site } = await load(id);
  return readReport(report, site);
}

test('adapters_reproduce_public_views', async () => {
  for (const [cut, row] of Object.entries(expected.ferry)) {
    const edition = await view(cut);
    assert.deepEqual(
      edition.claims.map(({ id }) => id),
      row.claims,
    );
    assert.deepEqual(
      edition.anchors.map(({ id }) => id),
      row.anchors,
    );
    assert.deepEqual(
      edition.links.map(({ from, predicate, to }) => [from, predicate, to]),
      expected.links.slice(0, row.links),
    );
    assert.deepEqual(edition.priorPredicates, prior);
    assert.deepEqual(edition.gamma, []);
    for (const claim of edition.claims) {
      const source = edition.sources.find((source) => source.id === claim.sourceId);
      assert.equal(source.excerpt, expected.excerpts[claim.id]);
    }
    const [porter, baker] = edition.claims[0].gaps[0].explanations;
    assert.deepEqual(porter.support, ['porter-account']);
    assert.deepEqual(
      baker.support,
      cut === 'r1' ? ['baker-account'] : ['baker-account', 'passenger-list'],
    );
    assert.deepEqual(porter.challenge, baker.support);
  }
  for (const [cut, row] of Object.entries(expected.withdrawal)) {
    const edition = await view(cut);
    assert.deepEqual(
      edition.claims.map(({ id }) => id),
      expected.questions,
    );
    assert.deepEqual(
      edition.claims.map(({ value }) => value),
      row.values,
    );
    assert.deepEqual(edition.links, []);
    assert.deepEqual(edition.priorPredicates, []);
    const write = edition.claims[1];
    const [gap] = write.gaps;
    const [committed, excluded] = gap.explanations;
    assert.equal(gap.id, 'write-result');
    if (cut === 'initial') {
      assert.equal(gap.state, 'open');
      assert.deepEqual(write.support, ['dispatch']);
      assert.deepEqual(
        gap.observations.map((o) => [o.id, o.wouldSupport, o.wouldChallenge]),
        [
          ['confirm', ['committed'], ['no-commit']],
          ['exclude', ['no-commit'], ['committed']],
        ],
      );
      assert.match(gap.observations[0].label, /receipt and an independent readback together/);
      assert.deepEqual(committed.support, []);
      assert.deepEqual(excluded.support, []);
    } else {
      assert.equal(gap.state, 'resolved');
      assert.deepEqual(write.support, ['dispatch', 'receipt', 'readback']);
      assert.deepEqual(committed.support, ['receipt', 'readback']);
      assert.deepEqual(excluded.challenge, committed.support);
      for (const id of committed.support) {
        const { excerpt } = edition.sources.find((source) => source.id === id);
        assert.match(excerpt, /synthetic/i);
        assert.match(excerpt, /op17/);
        assert.match(excerpt, /v42/);
      }
    }
  }
});

test('same-revision order, branch selection and rewind preserve the public cut', async () => {
  const { report, site } = await load('r1');
  const first = readReport(report, site);
  assert.equal((await view('r6')).claims.at(-1).id, 'return');
  assert.deepEqual(await view('r1'), first);

  const other = {
    ...report,
    editionId: 'alternate',
    position: { ...report.position, branch: 'alternate', revision: 3 },
  };
  assert.deepEqual(readReport(other, site).claims, first.claims);
  const swapped = structuredClone(report);
  swapped.scenes.reverse();
  assert.throws(() => readReport(swapped, site), /UnavailableTarget/);
  other.scenes[2].links.push({ predicate: 'cites', to: 'manifest' });
  assert.throws(() => readReport(other, site), /UnavailableTarget/);
});

test('raw reports cannot choose disclosure rules, invent sources or round a cutoff', async () => {
  const { report, site } = await load('r1');
  for (const extra of [
    { format: 'scene.public/2' },
    { synthetic: false },
    { priorPredicates: [] },
  ]) {
    assert.throws(() => readReport({ ...report, ...extra }, site));
  }
  report.scenes[2].links[0].predicate = 'unknown';
  assert.throws(() => readReport(report, site));
  const { report: review, site: records } = await load('initial');
  for (const knownAt of ['2026-12-18T09:04:05.001Z', '2026-02-31T09:04:05Z']) {
    assert.throws(() =>
      readReport({ ...review, position: { ...review.position, knownAt } }, records),
    );
  }
  assert.throws(() => readReport(review, site));
  review.sources[0].fragment = 'absent';
  assert.throws(() => readReport(review, records));
});

test('an explicit context must agree with the selected public view', async () => {
  for (const [cut, bind, priorPredicates] of [
    ['r1', fromScene, prior],
    ['initial', fromAudit, []],
  ]) {
    const { report, site } = await load(cut);
    const { editionId, position, scope } = report;
    const context = { editionId, position, scope, priorPredicates };
    assert.deepEqual(bind(report, site, context), readReport(report, site));
    for (const override of [
      { scope: { ...scope, audience: 'other' } },
      { position: { ...position, branch: 'other' } },
      { editionId: 'other' },
      { priorPredicates: ['other:rule'] },
    ]) {
      assert.throws(() => bind(report, site, { ...context, ...override }));
    }
  }
});

test('unknown_vocabulary_needs_no_core_edit', () => {
  const sources = ['plot', 'log'].map((id, i) => {
    const excerpt = [
      '## Plot\n\nThe apple trees are in bloom.\n\n',
      '## Log\n\nWe found fruit on the same trees.\n',
    ][i];
    return {
      id,
      documentId: 'observations',
      fragment: id,
      excerpt,
      digest: createHash('sha256').update(excerpt).digest('hex'),
    };
  });
  const input = {
    format: 'astrok-story/1',
    profile: 'gamma34-eq21/1',
    gamma: [],
    sources,
    position: { kind: 'revision', branch: 'tour', revision: 4 },
    scope: { space: 'garden', audience: 'visitors', caseId: 'orchard', policy: 'summer' },
    editionId: 'counts',
    priorPredicates: ['survey:recounts'],
    claims: [
      {
        id: 'sample',
        subject: 'apple',
        value: 'in bloom',
        sourceId: 'plot',
        order: 0,
        support: [],
      },
      {
        id: 'repeat',
        subject: 'apple',
        value: 'fruiting',
        sourceId: 'log',
        order: 1,
        support: ['plot'],
      },
    ],
    links: [{ from: 'repeat', predicate: 'survey:recounts', to: 'sample' }],
    anchors: [],
  };
  const edition = parseEdition(input);
  assert.deepEqual(edition.links, input.links);
  assert.deepEqual(
    edition.claims.map((c) => c.value),
    ['in bloom', 'fruiting'],
  );
  assert.deepEqual(edition.claims[1].support, ['plot']);
  input.links[0].to = 'missing';
  assert.throws(() => parseEdition(input), /UnavailableTarget/);
});

test('Scene qualifications refer to earlier testimony in the selected case', async () => {
  const { report, site } = await load('r1');
  report.scope.caseId = 'inquiry';
  report.scenes[1].links[0].predicate = 'qualifies';
  const edition = readReport(report, site);
  assert.ok(edition.claims.every((claim) => claim.subject === 'inquiry'));
  assert.equal(edition.links[1].predicate, 'scene:qualifies');
  report.scenes[1].links[0].to = report.scenes[2].id;
  assert.throws(() => readReport(report, site), /UnavailableTarget/);
});
