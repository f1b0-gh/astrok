import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'astro';
import { loadSite } from '@astrokjs/okf/site';
import { compileEdition } from '@astrokjs/semantic/node';
import { storyConfig } from '../astro.config.mjs';
import { digest } from '../dist/build/inventory.js';

test('a different host renders the same report without importing either example binding', async () => {
  const parent = join(import.meta.dirname, '../.generated');
  await mkdir(parent, { recursive: true });
  await using temp = await mkdtempDisposable(join(parent, 'story-garden-'));
  const root = join(temp.path, 'knowledge');
  await mkdir(root);
  const documents = {
    'index.md': '# Orchard survey\n\n- [Field notes](notes.md)\n',
    'notes.md': `---
type: Observation
x-astrok-story:
  version: 1
  claims:
    - { id: sample, subject: apple, value: flowering, fragment: first, order: 0 }
    - id: repeat
      subject: apple
      value: fruiting
      fragment: second
      order: 1
      links: [{ predicate: 'survey:recounts', to: sample }]
---

# Field notes

## First

The tree was in bloom.

## Second

The tree bore fruit.
`,
  };
  for (const [file, text] of Object.entries(documents)) await writeFile(join(root, file), text);
  const site = await loadSite({ root, strictLinks: true });
  const edition = compileEdition(site, {
    scope: { space: 'garden', audience: 'visitors', caseId: 'orchard', policy: 'summer' },
    editionId: 'counts',
    priorPredicates: ['survey:recounts'],
    position: { kind: 'revision', branch: 'tour', revision: 4 },
  });
  const view = {
    root,
    edition,
    title: 'Orchard survey',
    url: '/',
    prefix: '',
    downloads: false,
    documents: Object.fromEntries(
      Object.entries(documents).map(([file, text]) => [file, digest(text)]),
    ),
    evidenceLabel: 'Survey notes',
    sources: edition.sources.map((s) => ({
      ...s,
      title: 'Field notes',
      url: '/notes/#' + s.fragment,
      raw: '/okf/notes.md',
    })),
  };
  const out = join(temp.path, 'site');
  const config = storyConfig(
    { directory: temp.path, base: '/', mode: 'static', views: [view] },
    out,
  );
  config.vite.plugins.push({
    name: 'reject-example-bindings',
    enforce: 'pre',
    load(id) {
      if (id.includes('/src/bindings/')) throw new Error('Host binding entered the renderer');
    },
  });
  await build(config);
  const html = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(html, /survey:recounts/);
  assert.match(html, /href="\/notes\/#second"/);
  assert.match(html, /The tree bore fruit/);
  assert.match(html, /Survey notes/);
  assert.doesNotMatch(html, /scene:|audit|<script/i);
});
