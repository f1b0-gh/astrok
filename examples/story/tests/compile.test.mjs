import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadSite } from '@astrokjs/okf/site';
import { parseSource } from '@astrokjs/okf';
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
  assert.equal(doc.metadata.custom.keep, true);
  assert.deepEqual(
    edition.claims.map((c) => c.id),
    ['desertion', 'baker'],
  );
  assert.equal(edition.links[0].predicate, 'scene:challenges');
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
  const claims = doc.metadata.astrok_story.claims;
  claims[1].order = claims[0].order;
  assert.throws(() => compileEdition(site, context));
  claims[1].order = 1;
  claims[1].id = claims[0].id;
  assert.throws(() => compileEdition(site, context));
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
