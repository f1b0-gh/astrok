import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runInNewContext } from 'node:vm';
import { loadDeployment, writeDeploymentManifest } from '@astrokjs/astro/deployment';
import { writePwa, pwaIntegration } from '@astrokjs/pwa';

const base = '/library/';
async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), 'astrok-pwa-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'read'));
  await writeFile(join(root, 'read/index.html'), 'Reading');
  await writeFile(join(root, 'index.html'), 'Connected');
  await writeFile(join(root, 'logo.svg'), '<svg/>');
  await writeFile(join(root, 'excluded.json'), '{}');
  await writeDeploymentManifest(root, base);
  const options = {
    namespace: 'reading',
    name: 'Reading',
    shortName: 'Read',
    start: base + 'read/',
    offlinePage: base + 'read/',
    themeColor: '#fff',
    backgroundColor: '#000',
    icons: [{ src: base + 'logo.svg', type: 'image/svg+xml', sizes: 'any' }],
    include: (file) => file.path === 'read/index.html',
  };
  return { root, options };
}

test('opt-in PWA scopes assets, omits unreviewed content and rejects mixed deployments', async (t) => {
  const { root, options } = await fixture(t);
  const plugin = pwaIntegration((b) => {
    assert.equal(b, base);
    return options;
  });
  const { pathToFileURL } = await import('node:url');
  await plugin.hooks['astro:build:done']({ dir: pathToFileURL(root + '/') });
  const { routes } = await loadDeployment(root);
  const manifest = JSON.parse(routes.get(base + 'app.webmanifest').body);
  assert.equal(manifest.scope, base);
  assert.equal(manifest.start_url, base + 'read/');
  const script = routes.get(base + 'service-worker.js').body.toString();
  assert(!script.includes('excluded'));
  const handlers = {},
    deleted = [],
    saved = [];
  const origin = 'https://example.test';
  let corrupt = true;
  runInNewContext(script, {
    self: {
      registration: { scope: origin + base },
      addEventListener: (name, fn) => {
        handlers[name] = fn;
      },
    },
    crypto,
    URL,
    location: { origin },
    caches: {
      open: async () => ({ put: async (path) => saved.push(path) }),
      delete: async (name) => deleted.push(name),
      match: async (key) => key,
    },
    fetch: async (path, init) => {
      assert.equal(init.credentials, 'omit');
      assert.equal(init.redirect, 'error');
      return new Response(corrupt ? 'wrong version' : routes.get(path).body);
    },
  });
  // Both event APIs require their callback to be invoked during dispatch.
  function capture(dispatch) {
    const calls = [];
    dispatch((promise) => calls.push(promise));
    assert.equal(calls.length, 1);
    return calls[0];
  }
  const install = () => capture((waitUntil) => handlers.install({ waitUntil }));
  await assert.rejects(install(), /Build changed/);
  assert.equal(deleted.length, 1);
  corrupt = false;
  await install();
  assert.deepEqual(saved.sort(), [base + 'app.webmanifest', base + 'logo.svg', base + 'read']);
  const requests = [
    new Request(origin + base + 'read/', { method: 'POST' }),
    new Request(origin + base + 'read/', { headers: { authorization: 'Bearer test' } }),
    ...[
      '/api',
      base + 'read/?private=1',
      base + 'excluded.json',
      'https://foreign.test' + base + 'read/',
    ].map((path) => new Request(new URL(path, origin))),
  ];
  for (const request of requests)
    handlers.fetch({ request, respondWith: () => assert.fail('Private interception') });
  const hit = capture((respondWith) =>
    handlers.fetch({ request: new Request(origin + base + 'read/index.html'), respondWith }),
  );
  assert.equal(await hit, base + 'read');
});

test('rejects invalid names, external icons, uncached launch paths and fallback conflicts', async (t) => {
  const { root, options } = await fixture(t);
  for (const change of [
    { namespace: '' },
    { workerFile: '../bad.js' },
    { manifestFile: '../bad.webmanifest' },
    { icons: [{ src: 'https://other.invalid/img.svg', sizes: 'any', type: 'image/svg+xml' }] },
    { start: '/' },
    { offlinePage: base },
    { include: () => false },
    { include: () => true },
  ])
    await assert.rejects(writePwa(root, { ...options, ...change }));
  const { routes } = await loadDeployment(root);
  assert(!routes.has(base + 'service-worker.js'));
});
