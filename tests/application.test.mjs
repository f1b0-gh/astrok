import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rm, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { compileKnowledge, generateSite } from '@astrokjs/okf/site';
import {
  resolveArticle,
  evidenceFor,
  exampleInputs,
  exampleLink,
  searchIndex,
} from '@astrokjs/okf/browser';
import { okfIntegration } from '@astrokjs/astro';
import { loadDeployment, writeDeploymentManifest } from '@astrokjs/astro/deployment';

const close =
  '---\ntype: Action\ncommand: Close\ntitle: Close\ndescription: Check exposure\n---\n# Close\n\nOne kit.\n\n## Why this risk?\n\nSee [this][ref].\n\n### Wind\n\nWind detail.\n\n## Next\n\nOutside.\n\n[ref]: ../other.md#other\n';
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'astrok-app-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const root = join(dir, 'knowledge');
  await mkdir(join(root, 'actions'), { recursive: true });
  await writeFile(join(root, 'actions/close.md'), close);
  await writeFile(join(root, 'other.md'), '---\ntype: Future\n---\n# Other\n');
  return { dir, root, publicDir: join(dir, 'public'), docsDir: join(dir, 'docs') };
}
async function snapshot(dir) {
  const bytes = {};
  for (const file of await readdir(dir, { recursive: true, withFileTypes: true })) {
    if (file.isFile()) {
      const path = join(file.parentPath, file.name);
      bytes[path] = await readFile(path);
    }
  }
  return bytes;
}
test('policy runs before all direct and Astro writes, including graph, raw and search', async (t) => {
  const { dir, root, publicDir, docsDir } = await fixture(t);
  const policy = async (bundle) => {
    for (const path of bundle.assets.keys()) throw new Error('Rejected ' + path);
    for (const doc of bundle.documents) {
      if (
        !['other', 'actions/close', 'retired'].includes(doc.id) ||
        (doc.type === 'Action' && doc.metadata.command !== 'Close')
      )
        throw new Error('Rejected ' + doc.path);
    }
    if (!bundle.documents.some((doc) => doc.id === 'other')) throw new Error('Missing other.md');
  };
  const options = { root, publicDir, docsDir, policy, search: true };
  const integration = okfIntegration({ ...options, graph: true, sqlite: true });
  const setup = () =>
    integration.hooks['astro:config:setup']({
      config: { root: pathToFileURL(dir + '/'), base: '/' },
      logger: { info() {}, warn() {} },
      updateConfig() {},
    });
  const retired = join(root, 'retired.md');
  await writeFile(retired, '---\ntype: Gone\n---\n# Retired\n');
  await setup();
  const before = [await snapshot(docsDir), await snapshot(publicDir)];
  for (const [path, content] of [
    ['secret.md', '---\ntype: Draft\n---\n# Private'],
    ['private.png', 'secret'],
    ['actions/close.md', close.replace('command: Close', 'command: Wrong')],
  ]) {
    await writeFile(join(root, path), content);
    for (const run of [setup, () => generateSite(options)]) {
      await assert.rejects(run, (e) => e.message.includes(path));
      assert.deepEqual([await snapshot(docsDir), await snapshot(publicDir)], before);
    }
    if (path.startsWith('actions/')) await writeFile(join(root, path), close);
    else await rm(join(root, path));
  }
  await writeFile(retired, '---\ntype: Gone\nstatus: draft\n---\n# Retired\n');
  await setup();
  for (const tree of [await snapshot(docsDir), await snapshot(publicDir)]) {
    for (const [path, bytes] of Object.entries(tree)) {
      assert.doesNotMatch(path, /retired/);
      assert.equal(bytes.includes('retired.md'), false, path);
    }
  }
  await assert.rejects(generateSite({ ...options, policy: false }), /function/);
});
test('sections use canonical links, preserve nested content and definitions, and track source edits', async (t) => {
  const { root, publicDir } = await fixture(t);
  const { createMarkdownProcessor } = await import('@astrojs/markdown-remark');
  const renderer = await createMarkdownProcessor();
  const options = {
    root,
    base: '/portal/',
    strictLinks: true,
    render: async (source) => (await renderer.render(source)).code,
  };
  for (const text of ['Wind detail', 'Updated preview']) {
    await writeFile(join(root, 'actions/close.md'), close.replace('Wind detail', text));
    await generateSite({ ...options, publicDir, presentation: 'plain', search: true });
    const doc = (await compileKnowledge(options)).get('actions/close');
    assert.equal(doc.summary, 'Check exposure');
    assert.equal(doc.url, '/portal/actions/close/');
    assert.equal(doc.sourceUrl, '/portal/okf/actions/close.md');
    assert.equal(doc.links[0].url, '/portal/other/#other');
    const help = await doc.render({
      section: 'why-this-risk',
      heading: false,
      separateLinks: true,
    });
    assert.match(help, /target="_blank" rel="noopener"/);
    assert.match(help, /href="\/portal\/other\/#other"/);
    assert.doesNotMatch(help, /Why this risk|Outside|One kit/);
    assert.ok(help.includes(text));
    assert.ok((await doc.render()).includes(text));
    assert.equal((await doc.render({ excerpt: true })).trim(), '<p>One kit.</p>');
    await assert.rejects(doc.render({ section: 'gone' }), /close.md.*gone/);
    assert.ok((await readFile(join(publicDir, 'okf/actions/close.md'), 'utf8')).includes(text));
    const index = JSON.parse(await readFile(join(publicDir, 'okf/search.json'), 'utf8'));
    assert.deepEqual(searchIndex(index, text), [doc.id]);
  }
});
test('portable inventory is sorted and deterministic with aliases, actual script hashes and verified bytes', async (t) => {
  const { publicDir } = await fixture(t);
  await mkdir(join(publicDir, 'guide'), { recursive: true });
  const html =
    '<!--<script>fake</script>--><script src="/other.js"></script><script data-x=">">run()</script>';
  await writeFile(join(publicDir, 'guide/index.html'), html);
  await writeFile(join(publicDir, 'guide/index.html.gz'), gzipSync(html));
  await writeFile(join(publicDir, 'index.html'), 'home');
  for (const path of ['.env', '.private.js', 'room.sqlite', 'index.js.map', 'package.json'])
    await writeFile(join(publicDir, path), 'not public');
  await symlink(join(publicDir, 'index.html'), join(publicDir, 'link.html'));
  const m = await writeDeploymentManifest(publicDir, '/portal/');
  assert.deepEqual(m, await writeDeploymentManifest(publicDir, '/portal/'));
  assert.deepEqual(
    m.files.map((f) => f.path),
    ['guide/index.html', 'index.html'],
  );
  assert.deepEqual(m.files[0].scripts, [
    'sha256-' + createHash('sha256').update('run()').digest('base64'),
  ]);
  assert.deepEqual(Object.keys(m.files[0].variants), ['gzip']);
  assert.equal(m.files[1].variants, undefined);
  assert.ok(!JSON.stringify(m).includes(publicDir));
  await writeFile(join(publicDir, 'new.html'), 'no');
  const { routes } = await loadDeployment(publicDir);
  for (const route of ['/portal/guide', '/portal/guide/', '/portal/guide/index.html'])
    assert.equal(routes.get(route).body.toString(), html);
  assert.ok(!routes.has('/portal/new.html'));
  await writeFile(join(publicDir, 'index.html'), 'changed');
  await assert.rejects(loadDeployment(publicDir), /digest/);
});
test('public context requires explicit fallbacks and preserves stale evidence', () => {
  const docs = [{ topic: 'risk', versions: [4], locale: 'en', requires: ['wind'] }];
  const current = { version: 4, locale: 'en', capabilities: ['wind'] };
  assert.equal(resolveArticle(docs, 'risk', current), docs[0]);
  assert.equal(resolveArticle(docs, 'risk', { ...current, capabilities: [] }), undefined);
  assert.equal(resolveArticle(docs, 'risk', { ...current, version: 3 }), undefined);
  assert.equal(
    resolveArticle(docs, 'risk', { ...current, locale: 'fr' }, () => [current]),
    docs[0],
  );
  const record = {
    sourceId: 'theorem',
    claim: 'risk',
    kind: 'proof',
    version: 3,
    scope: 'one draw',
    tool: 'Lean',
    toolVersion: '4',
  };
  assert.deepEqual(evidenceFor([record], 4), [{ ...record, stale: true }]);
  assert.throws(() => evidenceFor([{}], 4));
  const link = exampleLink('/demo/', 'example');
  assert.equal(link.rel, 'noopener');
  assert.equal(exampleInputs([{ id: 'example', inputs: 5 }], link.href.slice(6)), 5);
  assert.equal(exampleInputs([{ id: 'example', inputs: 5 }], '#example=example&seed=2'), undefined);
});
