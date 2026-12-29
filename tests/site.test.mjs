import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { readBundle } from '@astrokjs/okf';
import { generateSite, loadSite, compileKnowledge } from '@astrokjs/okf/site';

async function fixture(t, files) {
  const temp = await mkdtemp(path.join(tmpdir(), 'okf-site-'));
  t.after(() => rm(temp, { recursive: true, force: true }));
  const options = {
    root: path.join(temp, 'knowledge'),
    docsDir: path.join(temp, 'docs'),
    publicDir: path.join(temp, 'public'),
  };
  await mkdir(options.root);
  for (const [file, text] of Object.entries(files)) {
    await mkdir(path.dirname(path.join(options.root, file)), { recursive: true });
    await writeFile(path.join(options.root, file), text);
  }
  return options;
}
const source = (body, extra = '') => `---\ntype: Experimental\n${extra}---\n${body}`;

test('generates clean pages, canonical links, raw sources and metadata manifest', async (t) => {
  const raw = source(
    '# Topic\n[Tokens](nested/auth.md#tokens)\n[Ref][a]\n\n[a]: /nested/auth.md\n\n```yaml\ntype: example\n```',
    'title: Topic\ncustom: {flag: true}\n',
  );
  const options = await fixture(t, {
    'topic.md': raw,
    'nested/auth.md': source('## Tokens\n![Diagram](diagram.svg)'),
    'nested/diagram.svg': '<svg xmlns="http://www.w3.org/2000/svg"/>',
  });
  await generateSite(options);
  const page = await readFile(path.join(options.docsDir, 'topic.md'), 'utf8');
  assert.match(page, /\/nested\/auth\/#tokens/);
  assert.match(page, /\[a\]: \/nested\/auth\//);
  assert.doesNotMatch(page, /custom:|flag:/);
  assert.doesNotMatch(page.split('---\n').slice(2).join('---\n'), /Experimental/);
  assert.match(page, /type: example/); // Code examples must survive metadata stripping.
  assert.equal(await readFile(path.join(options.publicDir, 'okf/topic.md'), 'utf8'), raw);
  const manifest = JSON.parse(
    await readFile(path.join(options.publicDir, 'okf/manifest.json'), 'utf8'),
  );
  const topic = manifest.documents.find((d) => d.id === 'topic');
  assert.deepEqual(topic.metadata.custom, { flag: true });
  assert.equal(topic.url, '/topic/');
  assert.equal(topic.sourceUrl, '/okf/topic.md');
  const authPage = await readFile(path.join(options.docsDir, 'nested/auth.md'), 'utf8');
  assert.match(authPage, /\/okf\/nested\/diagram.svg/);
  await access(path.join(options.publicDir, 'okf/nested/diagram.svg'));
  assert.match(await readFile(path.join(options.docsDir, 'index.md'), 'utf8'), /\/topic\//);
});

test('rebuild is deterministic and removes deleted source pages and assets', async (t) => {
  const options = await fixture(t, { 'topic.md': source('Body'), 'old.txt': 'old asset' });
  options.includeAsset = (file) => file.endsWith('.txt');
  await generateSite(options);
  await access(path.join(options.publicDir, 'okf/old.txt'));
  const before = await readFile(path.join(options.publicDir, 'okf/manifest.json'), 'utf8');
  await generateSite(options);
  assert.equal(await readFile(path.join(options.publicDir, 'okf/manifest.json'), 'utf8'), before);
  await rm(path.join(options.root, 'topic.md'));
  await rm(path.join(options.root, 'old.txt'));
  await generateSite(options);
  await assert.rejects(access(path.join(options.docsDir, 'topic.md')));
  await assert.rejects(access(path.join(options.publicDir, 'okf/topic.md')));
  await assert.rejects(access(path.join(options.publicDir, 'okf/old.txt')));
});

test('index routes resolve to directory URLs and case and spaces are retained', async (t) => {
  const options = await fixture(t, {
    'index.md': '# Home\n- [Guide](Guide%20One.md)\n- [Nested](nested/)\n',
    'Guide One.md': source('[Home](/index.md)'),
    'nested/index.md': '# Nested\n- [Home](/index.md)\n',
  });
  const result = await generateSite(options);
  assert.deepEqual(result.warnings, []);
  const manifest = JSON.parse(
    await readFile(path.join(options.publicDir, 'okf/manifest.json'), 'utf8'),
  );
  assert.equal(manifest.documents.find((d) => d.path === 'Guide One.md').url, '/Guide%20One/');
  assert.equal(manifest.documents.find((d) => d.path === 'nested/index.md').url, '/nested/');
  assert.equal(manifest.documents.find((d) => d.path === 'index.md').url, '/');
});

test('fails on route collisions and invalid input before replacing good output', async (t) => {
  const options = await fixture(t, { 'topic.md': source('Valid') });
  await generateSite(options);
  await mkdir(path.join(options.root, 'topic'));
  await writeFile(path.join(options.root, 'topic/index.md'), '# Topic\n- [Home](/index.md)');
  await assert.rejects(generateSite(options), /collision/i);
  await rm(path.join(options.root, 'topic'), { recursive: true });
  await writeFile(path.join(options.root, 'topic.md'), source('Bad', 'type: Duplicate\n'));
  await assert.rejects(generateSite(options), /YAML/);
  assert.match(await readFile(path.join(options.docsDir, 'topic.md'), 'utf8'), /Valid/);
});

test('regeneration supports replacing an asset directory with a file and back', async (t) => {
  const options = await fixture(t, { 'topic.md': source('Body'), 'assets/a.svg': '<svg/>' });
  options.includeAsset = () => true;
  await generateSite(options);
  await rm(path.join(options.root, 'assets'), { recursive: true });
  await writeFile(path.join(options.root, 'assets'), 'replacement');
  await generateSite(options);
  assert.equal(await readFile(path.join(options.publicDir, 'okf/assets'), 'utf8'), 'replacement');
  await rm(path.join(options.root, 'assets'));
  await mkdir(path.join(options.root, 'assets'));
  await writeFile(path.join(options.root, 'assets/new.svg'), '<svg/>');
  await generateSite(options);
  assert.equal(
    await readFile(path.join(options.publicDir, 'okf/assets/new.svg'), 'utf8'),
    '<svg/>',
  );
});

test('strict site publication rejects link diagnostics before changing outputs', async (t) => {
  for (const presentation of ['plain', 'starlight']) {
    const options = await fixture(t, { 'topic.md': source('# Topic\n[valid](#topic)\n') });
    options.presentation = presentation;
    await generateSite({ ...options, strictLinks: true });
    const rawFile = path.join(options.publicDir, 'okf/topic.md');
    const manifestFile = path.join(options.publicDir, 'okf/manifest.json');
    const raw = await readFile(rawFile, 'utf8');
    const manifest = await readFile(manifestFile, 'utf8');
    const page =
      presentation === 'starlight'
        ? await readFile(path.join(options.docsDir, 'topic.md'), 'utf8')
        : null;
    await writeFile(
      path.join(options.root, 'topic.md'),
      source(
        '# Topic\n[missing](missing.md)\n[heading](#gone)\n[escape](../secret.md)\n[bad](%ZZ.md)\n![asset](missing.svg)\n',
      ),
    );
    await assert.rejects(
      loadSite({ root: options.root, strictLinks: true }),
      (error) =>
        /Invalid internal links/.test(error.message) &&
        /topic.md:5: missing target missing.md/.test(error.message) &&
        /missing heading #gone/.test(error.message) &&
        /escapes the bundle/.test(error.message) &&
        /invalid URL encoding/.test(error.message) &&
        /missing target missing.svg/.test(error.message),
    );
    await assert.rejects(generateSite({ ...options, strictLinks: true }), /Invalid internal links/);
    assert.equal(await readFile(rawFile, 'utf8'), raw);
    assert.equal(await readFile(manifestFile, 'utf8'), manifest);
    if (page !== null)
      assert.equal(await readFile(path.join(options.docsDir, 'topic.md'), 'utf8'), page);
    const fresh = path.join(path.dirname(options.publicDir), 'fresh');
    await assert.rejects(
      generateSite({
        ...options,
        docsDir: path.join(fresh, 'docs'),
        publicDir: path.join(fresh, 'public'),
        strictLinks: true,
      }),
      /Invalid internal links/,
    );
    await assert.rejects(access(fresh), /ENOENT/);
  }
});

test('strict site publication preserves ordinary warnings and low-level warning-only mode', async (t) => {
  const options = await fixture(t, {
    'topic.md': source(
      '# Topic\n[valid](#topic)\n[external](https://unreachable.example.invalid/)\n',
      'custom: {kept: true}\n',
    ),
    'untyped.md': '# Skipped\n',
  });
  const site = await loadSite({ ...options, strictLinks: true });
  assert.ok(site.bundle.warnings.some((warning) => warning.includes('untyped.md')));
  assert.equal(site.documents[0].metadata.custom.kept, true);
  await generateSite({ ...options, strictLinks: true });
  await writeFile(path.join(options.root, 'topic.md'), source('[missing](missing.md)'));
  for (const strict of [{}, { strictLinks: false }]) {
    const bundle = await generateSite({ ...options, ...strict });
    assert.ok(bundle.warnings.some((warning) => warning.includes('missing target')));
  }
  await assert.rejects(loadSite({ ...options, strictLinks: 'false' }), /strictLinks/);
});

test('publication selects documents and assets before resolving links and pruning previous outputs', async (t) => {
  const options = await fixture(t, {
    'preview.md': source('Unpublished [broken](missing.md)', 'status: draft\n'),
    'topic.md': source('Public', 'status: future\n'),
    'assets/diagram.PNG': 'image',
    'assets/secret.txt': 'private',
    'download.pdf': 'pdf',
  });
  const all = await readBundle(options.root);
  assert.equal(all.documents.length, 2);
  assert.equal(all.assets.size, 3);
  const optedIn = await generateSite({
    ...options,
    includeDrafts: true,
    includeAsset: (file) => file === 'download.pdf',
  });
  assert.deepEqual([...optedIn.assets.keys()], ['download.pdf']);
  await access(path.join(options.docsDir, 'preview.md'));
  await access(path.join(options.publicDir, 'okf/download.pdf'));
  const published = await generateSite({
    ...options,
    strictLinks: true,
    search: true,
    policy(bundle) {
      assert.equal(bundle.documents.length, 2);
      assert.ok(bundle.assets.has('assets/secret.txt'));
      bundle.documents.splice(0);
    },
  });
  assert.deepEqual(
    published.documents.map((d) => d.id),
    ['topic'],
  );
  assert.deepEqual([...published.assets.keys()], ['assets/diagram.PNG']);
  for (const file of ['preview.md', 'download.pdf', 'assets/secret.txt'])
    await assert.rejects(access(path.join(options.publicDir, 'okf', file)), /ENOENT/);
  await assert.rejects(access(path.join(options.docsDir, 'preview.md')), /ENOENT/);
  for (const file of ['manifest.json', 'search.json'])
    assert.doesNotMatch(
      await readFile(path.join(options.publicDir, 'okf', file), 'utf8'),
      /preview|Unpublished/,
    );
  await writeFile(
    path.join(options.root, 'topic.md'),
    source('[Preview](preview.md) [Text](assets/secret.txt)'),
  );
  await assert.rejects(
    generateSite({ ...options, strictLinks: true }),
    /missing target preview\.md[\s\S]+missing target assets\/secret\.txt/,
  );
  await assert.rejects(loadSite({ ...options, includeDrafts: 'yes' }), /includeDrafts/);
  await assert.rejects(loadSite({ ...options, includeAsset: async () => false }), /includeAsset/);
});

test('app routes allow exact pathnames and preserve query and fragment under the base', async (t) => {
  const { root } = await fixture(t, { 'guide.md': source('[Editor](/editor/?a=1#title)') });
  const options = { root, strictLinks: true, base: '/portal/', appRoutes: ['/editor/'] };
  const site = await loadSite(options);
  const link = site.manifest.documents[0].links[0];
  assert.equal(link.url, '/portal/editor/?a=1#title');
  assert.equal(link.appRoute, true);
  assert.equal(link.targetPath, undefined);
  assert.match(site.documents[0].body, /\/portal\/editor\/\?a=1#title/);
  for (const route of [
    'editor',
    '//server/',
    '/../',
    '/%2e%2e/',
    '/a?query',
    '/a#title',
    '/missing.md',
  ])
    await assert.rejects(loadSite({ ...options, appRoutes: [route] }), /appRoutes/);
  for (const href of ['editor/', '/editor', '/editor/child/', '/typo/', '/missing.md']) {
    await writeFile(path.join(root, 'guide.md'), source('[Link](' + href + ')'));
    await assert.rejects(loadSite(options), /missing target/);
  }
});

test('raw HTML anchors and images use strict validation, source locations and base URLs', async (t) => {
  const { root } = await fixture(t, {
    'topic.md': source(
      'See <a data-x="yes" href="other.md#intro">here</a>.\n\n<div>\n  <IMG SRC=pic.svg alt="Pic">\n</div>\n\n`<img src=code.svg>`\n\n<!-- <a href="missing.md"> -->\n\n```html\n<img src=fence.svg>\n```',
    ),
    'other.md': source('# Intro'),
    'pic.svg': 'image',
  });
  const options = { root, base: '/portal/', strictLinks: true };
  const topic = (await loadSite(options)).documents.find((d) => d.id === 'topic');
  assert.deepEqual(
    topic.links.map((l) => [l.line, l.href]),
    [
      [4, 'other.md#intro'],
      [7, 'pic.svg'],
    ],
  );
  assert.match(topic.body, /data-x="yes" href="\/portal\/other\/#intro"/);
  assert.match(topic.body, /SRC="?\/portal\/okf\/pic.svg"? alt="Pic"/);
  await writeFile(
    path.join(root, 'topic.md'),
    source('<a href="other.md#missing">here</a>\n\n<div>\n<img src="lost.svg">\n</div>'),
  );
  await assert.rejects(
    loadSite(options),
    /topic.md:4: missing heading #missing[\s\S]+topic.md:7: missing target lost.svg/,
  );
});

test('publishing edits only destinations in directives, math, references and rendered sections', async (t) => {
  const body =
    '## Demo\r\n\r\n:::note[Title]\r\n$a_b$ + $x_{i}$  \r\n[go](<other.md> "title") and [go][ref]\r\n:::\r\n\r\n## Next\r\n\r\n[ref]: other.md  "Title"\r\n';
  const options = await fixture(t, { 'topic.md': source(body), 'other.md': source('Other') });
  const expected = body.replaceAll('other.md', '/docs/other/');
  const config = { ...options, base: '/docs/', strictLinks: true };
  const site = await loadSite(config);
  assert.ok(site.pages.get('topic.md').endsWith(expected));
  const topic = (await compileKnowledge({ ...config, render: (md) => md })).get('topic');
  assert.equal(await topic.render(), expected);
  const section = await topic.render({ section: 'demo' });
  assert.ok(section.includes(expected.split('\r\n\r\n## Next')[0]));
  const excerpt = await topic.render({ excerpt: true });
  assert.ok(
    excerpt.startsWith(
      expected.slice(expected.indexOf(':::note'), expected.indexOf('## Next')).trimEnd(),
    ),
  );
  assert.match(excerpt, /^\[ref\]: \/docs\/other\/  "Title"/m);
  assert.match(section, /^\[ref\]: \/docs\/other\/  "Title"/m);
  assert.doesNotMatch(section, /## Next/);
});

test('linked images and HTML inside link labels keep both destinations in source order', async (t) => {
  const { root } = await fixture(t, {
    'topic.md': source(
      '[![Alt](pic.svg "image")](<other.md> "article") [<img src="pic.svg">](other.md)',
    ),
    'other.md': source('Other'),
    'pic.svg': 'image',
  });
  const site = await loadSite({ root, base: '/portal/', strictLinks: true });
  assert.equal(
    site.documents.find((document) => document.id === 'topic').body,
    '[![Alt](/portal/okf/pic.svg "image")](</portal/other/> "article") [<img src="/portal/okf/pic.svg">](/portal/other/)',
  );
});
