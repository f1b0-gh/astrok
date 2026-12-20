import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadSite } from '@astrokjs/okf/site';
import { parseSource, readMetadata } from '@astrokjs/okf';
import { compileEdition, resolveSources } from '@astrokjs/semantic/node';
import { parseEdition } from '@astrokjs/semantic';

const root = fileURLToPath(new URL('../fixtures/author/knowledge/', import.meta.url));
const context = {
  scope: { space: 'stories', caseId: 'crossing', audience: 'public', policy: 'v1' },
  position: { kind: 'revision', branch: 'main', revision: 1 },
  editionId: 'first',
  priorPredicates: ['scene:challenges'],
};
test('author_ids_survive_heading_changes', async () => {
  const site = await loadSite({ root, strictLinks: true });
  const doc = site.bundle.documents.find((d) => d.id === 'crossing');
  const original = structuredClone(doc.metadata);
  const edition = compileEdition(site, context);
  assert.deepEqual(doc.metadata, original);
  assert.equal(doc.metadata['x-example-review'].keep, true);
  assert.deepEqual(
    edition.claims.map((c) => c.id),
    ['desertion', 'baker'],
  );
  assert.deepEqual(edition.links, [
    { from: 'baker', predicate: 'scene:challenges', to: 'desertion' },
  ]);
  assert.deepEqual(
    edition.sources.map((s) => s.fragment),
    ['report', 'witness'],
  );
  assert.deepEqual(edition.gamma, []);
  assert.deepEqual(parseEdition(edition), edition);
  const changed = doc.source.replace('## Witness', '## Testimony');
  const replaceDoc = (source) => {
    const parsed = parseSource(source, doc.path);
    Object.assign(doc, parsed.document);
    site.raw.set(doc.path, source);
  };
  replaceDoc(changed);
  assert.throws(() => compileEdition(site, context), /fragment/);
  replaceDoc(changed.replace('fragment: witness', 'fragment: testimony'));
  const next = compileEdition(site, context);
  assert.equal(next.claims[1].id, 'baker');
  assert.notEqual(next.sources[1].digest, edition.sources[1].digest);
  const claims = doc.metadata['x-astrok-story'].claims;
  claims[1].order = claims[0].order;
  assert.throws(() => compileEdition(site, context));
  claims[1].order = 1;
  claims[1].id = claims[0].id;
  assert.throws(() => compileEdition(site, context));
});
test('only the story compiler interprets concept annotations', async () => {
  const site = await loadSite({ root, strictLinks: true });
  const doc = site.bundle.documents.find((d) => d.id === 'crossing');
  const index = site.bundle.documents.find((d) => d.kind === 'index');
  index.metadata['x-astrok-story'] = { version: 99 };
  assert.equal(compileEdition(site, context).claims.length, 2);

  const source = doc.source.replace('version: 1', 'version: 2');
  Object.assign(doc, parseSource(source, doc.path).document);
  site.raw.set(doc.path, source);
  assert.equal(doc.type, 'Scene');
  assert.equal(doc.metadata['x-astrok-story'].version, 2);
  assert.match(doc.body, /disputes the .*report/);
  assert.doesNotMatch(doc.body, /x-astrok-story/);
  assert.throws(() => compileEdition(site, context), /crossing\.md.*x-astrok-story.*version/);
  assert.equal(doc.source, source);
  assert.equal(doc.metadata['x-astrok-story'].version, 2);
  delete doc.metadata['x-astrok-story'];
  assert.deepEqual(compileEdition(site, context).claims, []);
});

test('foreign keys at every depth stay in OKF and never enter an edition', async () => {
  const site = await loadSite({ root });
  const doc = site.bundle.documents.find((d) => d.id === 'crossing');
  const story = doc.metadata['x-astrok-story'];
  const claim = story.claims[1];
  const explanation = { id: 'mist', text: 'Low visibility', support: [], challenge: [] };
  const observation = {
    id: 'log',
    label: 'Log',
    ifObserved: 'A weather record reports fog',
    wouldSupport: ['mist'],
    wouldChallenge: [],
  };
  const gap = {
    id: 'weather',
    question: 'Was it foggy?',
    state: 'open',
    explanations: [explanation],
    observations: [observation],
  };
  claim.gaps = [gap];
  const expected = compileEdition(site, context);
  for (const item of [doc.metadata, story, claim, claim.links[0], gap, explanation, observation]) {
    item['x-other-tool'] = { label: 'unrelated' };
    item.future = [1, 2];
  }
  const original = structuredClone(doc.metadata);
  assert.deepEqual(compileEdition(site, context), expected);
  assert.deepEqual(doc.metadata, original);
  assert.throws(() => parseEdition({ ...expected, future: true }), /Invalid edition/);
});

test('OKF provenance, trust and freshness stay separate from story evidence', async () => {
  const site = await loadSite({ root });
  const doc = site.bundle.documents.find((d) => d.id === 'crossing');
  const expected = compileEdition(site, context);
  const source = doc.source.replace(
    'type: Scene',
    `type: Witness ledger
sources: { resource: 'https://example.org/report', x-example-label: disputed }
generated: { by: 'example/1', at: '2026-03-02' }
verified: { by: 'human:editor', at: '2026-03-01', x-example-note: stale }
stale_after: unknown
x-example-extra: { nested: true }`,
  );
  Object.assign(doc, parseSource(source, doc.path).document);
  site.raw.set(doc.path, source);
  const before = structuredClone(doc.metadata);
  const metadata = readMetadata(doc.metadata);
  assert.equal(metadata.trustTier, 'unverified');
  assert.equal(metadata.freshness, 'malformed');
  assert.equal(metadata.sources[0]['x-example-label'], 'disputed');
  assert.equal(metadata.verified[0]['x-example-note'], 'stale');
  assert.deepEqual(compileEdition(site, context), expected);
  assert.deepEqual(doc.metadata, before);
  assert.equal(site.raw.get(doc.path), source);
});

test('empty optional annotations act like absent keys', async () => {
  const site = await loadSite({ root });
  const doc = site.bundle.documents.find((d) => d.id === 'crossing');
  const story = doc.metadata['x-astrok-story'];
  const expected = compileEdition(site, context);
  for (const empty of [null, '', []]) {
    doc.metadata['x-astrok-story'] = empty;
    assert.deepEqual(compileEdition(site, context).claims, []);
    doc.metadata['x-astrok-story'] = story;
    Object.assign(story.claims[0], { support: empty, links: empty, gaps: empty, replaces: empty });
    assert.deepEqual(compileEdition(site, context), expected);
  }
});

test('authors cannot attach an outgoing link to another claim by overriding its origin', async () => {
  const site = await loadSite({ root });
  const doc = site.bundle.documents.find((d) => d.id === 'crossing');
  doc.metadata['x-astrok-story'].claims[1].links[0].from = 'desertion';
  assert.throws(
    () => compileEdition(site, context),
    /crossing\.md.*x-astrok-story.*claims\.1\.links\.0/,
  );
});

test('a link across concepts needs both claims in the approved edition', async () => {
  const site = await loadSite({ root, strictLinks: true });
  const source = `---
type: Review
x-astrok-story:
  version: 1
  claims:
    - id: review
      subject: ferry
      value: follow-up
      order: 2
      fragment: notes
      links: [{ predicate: 'scene:questions', to: baker }]
---
## Notes

We still need to check the [witness account](crossing.md#witness).
`;
  const review = parseSource(source, 'review.md').document;
  site.bundle.documents.unshift(review);
  site.raw.set(review.path, source);
  const edition = compileEdition(site, context);
  assert.deepEqual(
    edition.links.find((link) => link.from === 'review'),
    {
      from: 'review',
      predicate: 'scene:questions',
      to: 'baker',
    },
  );
  assert.equal(edition.sources.find((s) => s.id === 'review').documentId, 'review');
  site.bundle.documents = [review];
  assert.throws(() => compileEdition(site, context), /UnavailableTarget/);
});

test('hash the original section including nested headings, fences, accents and CRLF', async () => {
  const site = await loadSite({ root });
  const doc = site.bundle.documents.find((d) => d.id === 'crossing');
  const excerpt = '## Café\r\n\r\n~~~md\r\n## Example\r\n~~~\r\n### Subsection\r\nNote.\r\n';
  const source = '---\r\ntype: Future\r\n---\r\n## Café\r\nFirst.\r\n' + excerpt + '## End\r\n';
  Object.assign(doc, parseSource(source, doc.path).document);
  site.raw.set(doc.path, source);
  const [entry] = resolveSources(site, [{ id: 'one', documentId: 'crossing', fragment: 'café-1' }]);
  assert.equal(entry.excerpt, excerpt);
  assert.equal(entry.digest, createHash('sha256').update(excerpt).digest('hex'));
  assert.throws(() =>
    resolveSources(site, [{ id: 'two', documentId: 'crossing', fragment: 'example' }]),
  );
});
