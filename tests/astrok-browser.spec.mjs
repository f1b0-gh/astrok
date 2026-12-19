import { test, expect } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

const base = process.env.ASTROK_BASE || '/';
test('static documentation and agent source work without JavaScript', async ({
  browser,
  request,
  baseURL,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${baseURL}${base}`);
  await expect(page.getByRole('heading', { name: 'Astrok', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Workspace guide', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Workspace guide' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText('type: Guide');
  const manifest = await (await request.get(`${base}okf/manifest.json`)).json();
  expect(manifest.documents.find((row) => row.path === 'guide.md').metadata.future).toEqual({
    nested: { retained: true },
  });
  for (const row of manifest.documents) {
    expect((await request.get(row.sourceUrl)).ok()).toBeTruthy();
    expect((await request.get(row.url)).ok()).toBeTruthy();
  }
  await context.close();
});

test('shared controls, stream, table, request replacement and instance isolation', async ({
  page,
}) => {
  const rowRequests = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === `${base}api/rows`) rowRequests.push(request.url());
  });
  await page.goto(`${base}workspace/`);
  const first = page.locator('[data-workspace="first"]');
  const second = page.locator('[data-workspace="second"]');
  await expect(first.locator('[data-summary]')).toHaveText('Before mount');
  await first.getByRole('button', { name: 'Select beta' }).click();
  await expect(first.locator('[data-selected]')).toHaveText('beta');
  await expect(second.locator('[data-selected]')).toHaveText('alpha');
  await first.getByRole('button', { name: 'Toggle selection' }).click();
  await expect(first.locator('[data-selected]')).toHaveText('alpha');
  await expect(first.getByLabel('Selection')).toHaveValue('alpha');
  await first.getByLabel('Selection').selectOption('alpha');
  await expect(first.locator('[data-selected]')).toHaveText('alpha');
  await first.getByRole('button', { name: 'Load rows' }).click();
  await first.getByLabel('Selection').selectOption('beta');
  await first.getByRole('button', { name: 'Load rows' }).click();
  await expect(first.getByRole('cell', { name: 'beta item 1', exact: true })).toBeVisible();
  expect(rowRequests).toHaveLength(2);
  await expect(first.getByRole('cell', { name: 'alpha item 1', exact: true })).toHaveCount(0);
  await first.getByRole('button', { name: 'Stream summary' }).click();
  await expect(first.locator('[data-summary]')).toHaveText('Stream complete');
  await expect(first.locator('[data-fragment-message]')).toHaveText('Server fragment updated');
  await first.getByRole('button', { name: 'Request failure' }).click();
  await expect(first.getByRole('alert')).toContainText('503');
  await first.getByRole('button', { name: 'Load rows' }).click();
  await expect(first.getByRole('cell', { name: 'beta item 1', exact: true })).toBeVisible();
  expect(rowRequests).toHaveLength(4);
});

test('disposal, remount and morph boundaries retain one live owner', async ({ page }) => {
  await page.goto(`${base}workspace/`);
  const first = page.locator('[data-workspace="first"]');
  await first.getByRole('button', { name: 'Select beta' }).click();
  await expect(first.locator('[data-selected]')).toHaveText('beta');
  await page.getByRole('button', { name: 'Remount workspaces' }).click();
  await expect(first.locator('[data-selected]')).toHaveText('alpha');
  await first.getByRole('button', { name: 'Count click' }).click();
  await expect(first.locator('[data-clicks]')).toHaveText('1');
  await first.getByRole('button', { name: 'Test update protection' }).click();
  await expect(first.getByRole('alert')).toContainText('protected');
  await expect(first.getByRole('button', { name: 'Load rows' })).toBeVisible();
  await first.getByLabel('Panel note').fill('Keep my draft');
  await first.getByRole('button', { name: 'Stream summary' }).evaluate((button) => {
    if (button instanceof HTMLButtonElement) button.click();
  });
  await expect(first.locator('[data-fragment-message]')).toHaveText('Server fragment updated');
  await expect(first.getByLabel('Panel note')).toBeFocused();
  await expect(first.getByLabel('Panel note')).toHaveValue('Keep my draft');
  const token = await page.evaluate(() => {
    const value = crypto.randomUUID();
    Reflect.set(window, '__astrokNavigationTest', value);
    return value;
  });
  await page.getByRole('link', { name: 'Alternate workspace', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Alternate workspace', exact: true }),
  ).toBeVisible();
  expect(await page.evaluate(() => Reflect.get(window, '__astrokNavigationTest'))).toBe(token);
  await expect(first.locator('[data-clicks]')).toHaveText('0');
  await first.getByRole('button', { name: 'Count click' }).click();
  await expect(first.locator('[data-clicks]')).toHaveText('1');
  await page.getByRole('link', { name: 'astrok home', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Astrok', exact: true })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main' }).getByText('Demos', { exact: true }).click();
  await page.getByRole('link', { name: 'Workspace', exact: true }).click();
  await expect(first.locator('[data-clicks]')).toHaveText('0');
});

test('fixture validates routes and preserves exact integer payloads', async ({ request }) => {
  expect((await request.get(`${base}api/rows?selection=invalid`)).status()).toBe(400);
  expect((await request.get(`${base}api/stream?region=unknown`)).status()).toBe(400);
  expect((await request.post(`${base}api/rows?selection=alpha`)).status()).toBe(404);
  const rows = await (await request.get(`${base}api/rows?selection=beta`)).json();
  expect(rows.rows[0].id).toBe('18446744073709551000');
});

test('static reading loads no scripts and data requests stay on demand', async ({
  page,
}, testInfo) => {
  const scripts = [];
  const bodies = [];
  const api = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.startsWith(`${base}api/`)) api.push(request.url());
  });
  page.on('response', (response) => {
    if (response.request().resourceType() === 'script') {
      scripts.push(response.url());
      bodies.push(response.body().then((bytes) => bytes.length));
    }
  });
  await page.goto(base);
  await expect(page.getByRole('heading', { name: 'Astrok', exact: true })).toBeVisible();
  expect(scripts).toHaveLength(0);
  await page.getByRole('navigation', { name: 'Main' }).getByText('Demos', { exact: true }).click();
  await page.getByRole('link', { name: 'Workspace', exact: true }).click();
  await expect(page.locator('[data-workspace="first"] [data-summary]')).toHaveText('Before mount');
  expect(api).toHaveLength(0);
  const sizes = await Promise.all(bodies);
  const metrics = {
    base,
    project: testInfo.project.name,
    scripts: scripts.length,
    decodedJavaScriptBytes: sizes.reduce((sum, value) => sum + value, 0),
    initialDataRequests: api.length,
  };
  await writeFile(testInfo.outputPath('payload.json'), JSON.stringify(metrics, null, 2) + '\n');
  await testInfo.attach('payload', {
    body: JSON.stringify(metrics),
    contentType: 'application/json',
  });
});

test('stale hypermedia unmount preserves a remount and final disposal stops observation', async ({
  page,
}) => {
  const { build } = await import('vite');
  const { fileURLToPath } = await import('node:url');
  const path = await import('node:path');
  const root =
    process.env.ASTROK_CONSUMER ||
    fileURLToPath(new URL('../examples/workspace/', import.meta.url));
  const entry = path.join(root, '__astrok_lifecycle_test__.js');
  // Resolve public entrypoints from the selected consumer, including its tarballs.
  const result = await build({
    root,
    configFile: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'astrok-lifecycle-test-entry',
        resolveId(id) {
          if (id === entry) return entry;
        },
        load(id) {
          if (id === entry)
            return 'export {flush} from "solid-js"; export {createHypermedia} from "@astrokjs/runtime/hypermedia"; export {createSharedState} from "@astrokjs/runtime";';
        },
      },
    ],
    build: { write: false, lib: { entry, formats: ['es'] } },
  });
  const outputs = Array.isArray(result) ? result : [result];
  const module = outputs
    .flatMap((output) => output.output)
    .find((output) => output.type === 'chunk' && output.isEntry);
  expect(module).toBeTruthy();
  await page.route('**/__astrok_lifecycle_test__.js', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: module.code }),
  );
  await page.goto(base);
  const observed = await page.evaluate(async () => {
    const { createHypermedia, createSharedState, flush } =
      await import('/__astrok_lifecycle_test__.js');
    const shared = createSharedState({ clicks: 0 }, (input) => {
      if (!input || typeof input !== 'object' || typeof input.clicks !== 'number')
        throw new Error('Invalid click count');
      return { clicks: input.clicks };
    });
    const root = document.createElement('section');
    root.innerHTML = '<button data-on:click="increment">Original</button>';
    document.body.append(root);
    const NativeMutationObserver = window.MutationObserver;
    let callbacks = 0;
    // Keep the real browser observer; count deliveries to detect orphaned observers.
    window.MutationObserver = class extends NativeMutationObserver {
      constructor(callback) {
        super((records, observer) => {
          callbacks++;
          callback(records, observer);
        });
      }
    };
    const hypermedia = createHypermedia(shared, {
      allowedPaths: [],
      handlers: {
        increment: {
          run: (state) => {
            state.clicks++;
          },
        },
      },
    });
    try {
      const staleUnmount = hypermedia.mount(root);
      staleUnmount();
      hypermedia.mount(root);
      staleUnmount();
      root.querySelector('button').click();
      // Read committed store values, including after the final pair of clicks
      // so a leaked handler cannot pass by deferring its write.
      flush();
      const afterStaleUnmount = shared.state.clicks;
      const added = document.createElement('button');
      added.setAttribute('data-on:click', 'increment');
      root.append(added);
      await new Promise((resolve) => setTimeout(resolve, 0));
      added.click();
      flush();
      const afterAddedControl = shared.state.clicks;
      hypermedia.dispose();
      const beforeDisposedMutation = callbacks;
      root.append(document.createElement('span'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      root.querySelector('button').click();
      added.click();
      flush();
      return {
        afterStaleUnmount,
        afterAddedControl,
        afterDisposal: shared.state.clicks,
        callbacksAfterDisposal: callbacks - beforeDisposedMutation,
      };
    } finally {
      hypermedia.dispose();
      shared.dispose();
      window.MutationObserver = NativeMutationObserver;
      root.remove();
    }
  });
  expect(observed).toEqual({
    afterStaleUnmount: 1,
    afterAddedControl: 2,
    afterDisposal: 2,
    callbacksAfterDisposal: 0,
  });
});

test('AI agents page is discoverable without scripts and exposes canonical sources', async ({
  browser,
  request,
  baseURL,
  viewport,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false, viewport });
  const page = await context.newPage();
  await page.goto(`${baseURL}${base}`);
  await page
    .getByRole('navigation', { name: 'Main' })
    .getByRole('link', { name: 'AI agents', exact: true })
    .click();
  await expect(page).toHaveURL(`${baseURL}${base}agents/`);
  await expect(page.getByRole('heading', { name: 'For AI agents', exact: true })).toBeVisible();
  await expect(page.locator('[data-agent-prompt]')).toContainText(
    new URL(`${base}okf/manifest.json`, process.env.ASTROK_SITE || 'http://127.0.0.1:4338').href,
  );
  expect((await request.get(`${base}llms.txt`)).ok()).toBe(true);
  expect((await request.get(`${base}graph/graph.json`)).ok()).toBe(true);
  expect((await request.get(`${base}graph/knowledge.sqlite`)).status()).toBe(404);
  await expect(page.locator('body')).not.toContainText('type: Guide');
  await expect(page.locator('script')).toHaveCount(0);
  const source = page.getByRole('link', { name: 'View Markdown', exact: true });
  await expect(source).toHaveAttribute('href', `${base}okf/agents.md`);
  const markdown = await request.get(await source.getAttribute('href'));
  expect(markdown.ok()).toBe(true);
  expect(await markdown.text()).toContain('title: For AI agents');
  const manifest = await (await request.get(`${base}okf/manifest.json`)).json();
  expect(manifest.documents.find((document) => document.id === 'agents')).toMatchObject({
    path: 'agents.md',
    url: `${base}agents/`,
    sourceUrl: `${base}okf/agents.md`,
    type: 'Guide',
  });
  for (const href of await page
    .locator('main a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')))) {
    if (href?.startsWith(base)) expect((await request.get(href)).ok()).toBe(true);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  await context.close();
});

test('the guide launches a private editor that can recover one lost receipt', async ({ page }) => {
  await page.goto(base + 'guide/');
  await page.getByText('Try editing a private copy').click();
  await page.getByRole('textbox', { name: 'Summary', exact: true }).fill('Practice revision');
  await page.getByLabel('Lose the next reply after saving').check();
  await page.getByText('Save copy', { exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Reply lost');
  await expect(page.getByText('Save copy', { exact: true })).toBeDisabled();
  await page.getByText('Retry receipt', { exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved revision 1 · Practice revision');
  await page.getByText('Save copy', { exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Saved revision 2');
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Summary', exact: true })).not.toHaveValue(
    'Practice revision',
  );
});

test('editor keeps a draft across help, rotation and interruption', async ({ page }) => {
  const requests = [];
  page.on('request', (req) => {
    if (req.url().endsWith('/okf/search.json')) requests.push(req.url());
  });
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(base + 'editor/');
  const summary = page.getByRole('textbox', { name: 'Summary', exact: true });
  await summary.fill('Local revision');
  const help = page.getByRole('button', { name: 'Editing help' });
  await help.click();
  expect(requests).toHaveLength(0);
  await page.getByRole('searchbox').fill('hosted sample');
  await expect(page.locator('dialog a:visible')).toHaveCount(1);
  expect(requests).toHaveLength(1);
  await page.setViewportSize({ width: 640, height: 320 });
  await page.getByRole('button', { name: 'Close help' }).click();
  await expect(help).toBeFocused();
  await expect(summary).toHaveValue('Local revision');
  await page.getByRole('button', { name: 'Edit summary' }).click();
  await expect(summary).toBeHidden();
  const surface = page.locator('#diagram');
  await surface.press('+');
  await expect(surface).toHaveAttribute('data-zoom', '1.50');
  await surface.press('ArrowDown');
  await surface.press('0');
  await expect(surface).toHaveAttribute('data-zoom', '1.00');
  await page.getByRole('button', { name: 'Edit summary' }).click();
  await page.getByRole('checkbox').check();
  await page.locator('#save').click();
  await page.evaluate(() => {
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });
  await expect(page.getByRole('status')).toContainText('Reply lost');
  await page.locator('#retry').click();
  await expect(page.getByRole('status')).toContainText('Saved revision 1 · Local revision');
});

import AxeBuilder from '@axe-core/playwright';
import { approvedHits, preserved, restored, singleEffect } from '@astrokjs/testing';

test('preview and search use independent workers and preserve the draft and receipt', async ({
  page,
  request,
  baseURL,
}) => {
  const workers = [];
  page.on('worker', (worker) => workers.push(worker.url()));
  await page.goto(base + 'guide/');
  expect(workers).toHaveLength(0);
  await page.goto(base + 'editor/');
  const draft = page.locator('textarea');
  const preview = page.locator('#preview');
  const state = () =>
    page.evaluate(() => ({
      draft: document.querySelector('textarea').value,
      revision: Number(
        document.querySelector('[role=status]').textContent.match(/revision (\d+)/)?.[1] ?? 0,
      ),
      preview: document.querySelector('#preview').textContent,
      writes: window.saveEvents,
    }));
  await page.evaluate(() => {
    window.saveEvents = 0;
    document.querySelector('form').addEventListener('submit', () => window.saveEvents++);
  });
  expect(workers).toHaveLength(0);
  await draft.fill('# **First**');
  await expect(preview).toHaveText('First');
  await draft.fill('# Obsolete');
  await draft.fill('# **Last**\n\n<script>window.bad = true</script>');
  await expect(preview).toHaveText('Last');
  expect(await page.evaluate(() => !!window.bad)).toBe(false);
  const before = await state();
  const docs = (await (await request.get(base + 'okf/manifest.json')).json()).documents;
  await page.route('**/okf/search.json', async (route) => {
    const json = await (await route.fetch()).json();
    json[0].text += ' filler'.repeat(8000);
    await route.fulfill({ json });
  });
  await page.click('#help');
  const search = page.getByRole('searchbox');
  await search.fill('filler');
  await page.locator('dialog a[data-article=agents]:visible').waitFor();
  await search.fill('not a match');
  await search.fill('hosted sample');
  await expect(page.locator('dialog a:visible')).toHaveCount(1);
  await expect(page.locator('dialog a:visible')).toHaveAttribute('data-article', 'guide');
  approvedHits(
    new URL(base, baseURL).href,
    docs.map((d) => d.url),
    await page.locator('dialog a:visible').evaluateAll((links) => links.map((a) => a.href)),
  );
  expect(workers.some((url) => url.includes('preview.worker'))).toBe(true);
  expect(workers.some((url) => url.includes('search.worker'))).toBe(true);
  const audit = await new AxeBuilder({ page }).include('dialog').analyze();
  expect(audit.violations.map((item) => item.id)).toEqual([]);
  await page.click('#close');
  await expect(page.locator('#help')).toBeFocused();
  restored('help', await page.evaluate(() => document.activeElement.id));
  preserved(before, await state());
  await page.check('[name=drop]');
  await page.click('#save');
  await expect(page.locator('#retry')).toBeVisible();
  await page.click('#help');
  await page.click('#close');
  await page.click('#retry');
  await expect(page.getByRole('status')).toContainText('Saved revision 1');
  const after = await state();
  singleEffect(0, after.revision, after.writes);
  expect(after.draft).toBe(before.draft);
});
test('the optional outline keeps its parser across rapid edits and navigates to the latest block', async ({
  page,
}) => {
  const wasm = [],
    workers = [];
  page.on('request', (r) => {
    if (r.url().includes('.wasm')) wasm.push(r.url());
  });
  page.on('worker', (worker) => {
    if (worker.url().includes('outline.worker')) workers.push(worker.url());
  });
  await page.goto(base + 'guide/');
  await page.goto(base + 'editor/');
  const draft = page.locator('textarea');
  await draft.fill('# First');
  await expect(page.locator('#preview')).toHaveText('First');
  expect(wasm).toHaveLength(0);
  await page.locator('#structure summary').click();
  await expect(page.locator('#structure button')).toContainText('First');
  await draft.fill('# Old');
  await draft.fill('# 🌱 New\n\n~~~rust\n# hidden\n~~~\n');
  const buttons = page.locator('#structure button');
  await expect(buttons).toHaveCount(2);
  await expect(buttons.first()).toHaveText('1 · Heading · 🌱 New');
  await expect(buttons.last()).toHaveText('3 · Fence · rust');
  await buttons.last().click();
  await expect(draft).toBeFocused();
  const selected = await draft.evaluate((d) => {
    if (!(d instanceof HTMLTextAreaElement)) throw Error('Expected the draft textarea');
    return d.value.slice(d.selectionStart, d.selectionEnd);
  });
  expect(selected).toBe('~~~rust\n# hidden\n~~~\n');
  expect(workers).toHaveLength(1);
  expect(wasm.some((url) => url.includes('tree-sitter-markdown'))).toBe(true);
  expect(wasm.every((url) => new URL(url).pathname.startsWith(base) && !url.includes('rust'))).toBe(
    true,
  );
});

test('the optional outline keeps unchanged blocks and scroll position across edits', async ({
  page,
}) => {
  await page.goto(base + 'editor/');
  const draft = page.locator('textarea');
  const code = page.locator('#structure pre');
  const body = '## Lesson 🌱\n\nText\n\n~~~rust\nlet n = 2;\n~~~\n\n'.repeat(160);
  const replaceDraft = (source) =>
    draft.evaluate((input, text) => {
      if (!(input instanceof HTMLTextAreaElement)) throw Error('Expected textarea');
      input.value = text;
      input.dispatchEvent(new Event('input'));
    }, source);
  await replaceDraft(body);
  await page.locator('#structure summary').click();
  await expect(code).toHaveJSProperty('textContent', body);
  const original = await code.evaluateHandle((pre) => {
    pre.scrollTop = 100;
    return {
      pre,
      buttons: [...document.querySelectorAll('#structure button')],
      marks: [...pre.querySelectorAll('mark')],
    };
  });
  await replaceDraft(body + 'Tail');
  await expect(code).toHaveJSProperty('textContent', body + 'Tail');
  expect(
    await original.evaluate(({ pre, buttons, marks }) => ({
      scroll: pre.scrollTop,
      buttons: buttons.filter((button) => button.isConnected).length,
      marks: marks.filter((mark) => mark.isConnected).length,
    })),
  ).toEqual({ scroll: 100, buttons: 320, marks: 320 });
  const front = '# First\n\n' + body;
  await replaceDraft(front);
  await expect(code).toHaveJSProperty('textContent', front);
  const retained = (shift) =>
    original.evaluate(({ pre, buttons, marks }, offset) => {
      const current = document.querySelectorAll('#structure button');
      const highlights = pre.querySelectorAll('mark');
      return (
        buttons.every((button, i) => button === current[i + offset]) &&
        marks.every((mark, i) => mark === highlights[i + offset])
      );
    }, shift);
  expect(await retained(1)).toBe(true);
  await expect(page.locator('#structure button').nth(1)).toHaveText('3 · Heading · Lesson 🌱');
  await replaceDraft(body);
  await expect(code).toHaveJSProperty('textContent', body);
  expect(await retained(0)).toBe(true);
  await original.dispose();
  await replaceDraft('# Too many\n'.repeat(1025));
  await expect(page.locator('[data-outline]')).toContainText('Outline unavailable');
  await expect(page.locator('#structure button')).toHaveCount(0);
  await replaceDraft('# Recovered');
  await expect(code).toHaveJSProperty('textContent', '# Recovered');
});

test('the optional outline selects only current ranges after inserted and removed blocks', async ({
  page,
}) => {
  await page.goto(base + 'editor/');
  const draft = page.locator('textarea');
  const code = page.locator('#structure pre');
  const buttons = page.locator('#structure button');
  const initial = '# First\n\n~~~rust\nlet n = 1;\n~~~\n';
  await draft.fill(initial);
  await page.locator('#structure summary').click();
  await expect(code).toHaveJSProperty('textContent', initial);
  const inserted = '# First\n\n## 🌲 Added\n\n~~~rust\nlet n = 2;\n~~~\n';
  const selection = () =>
    draft.evaluate((input) => {
      if (!(input instanceof HTMLTextAreaElement)) throw Error('Expected textarea');
      return input.value.slice(input.selectionStart, input.selectionEnd);
    });
  await draft.evaluate((input, text) => {
    if (!(input instanceof HTMLTextAreaElement)) throw Error('Expected textarea');
    input.value = text;
    input.dispatchEvent(new Event('input'));
    const second = document.querySelectorAll('#structure button').item(1);
    if (second instanceof HTMLButtonElement) second.click();
  }, inserted);
  expect(await selection()).toBe('');
  await expect(code).toHaveJSProperty('textContent', inserted);
  await expect(buttons.last()).toHaveText('5 · Fence · rust');
  await buttons.last().click();
  expect(await selection()).toBe('~~~rust\nlet n = 2;\n~~~\n');
  await draft.fill(initial);
  await expect(code).toHaveJSProperty('textContent', initial);
  await expect(buttons).toHaveCount(2);
  await buttons.last().click();
  expect(await selection()).toBe('~~~rust\nlet n = 1;\n~~~\n');
  await draft.fill('Plain');
  await expect(buttons).toHaveCount(0);
  await expect(code).toHaveJSProperty('textContent', 'Plain');
  await draft.fill('# Again');
  await expect(buttons).toHaveText('1 · Heading · Again');
});

test('blocked workers keep plain text editing and approved links available', async ({ page }) => {
  await page.addInitScript(() => {
    window.Worker = class {
      constructor() {
        throw Error('disabled');
      }
    };
  });
  await page.goto(base + 'editor/');
  await page.fill('textarea', 'My draft');
  await expect(page.locator('#preview')).toContainText('Preview unavailable');
  await page.locator('#structure summary').click();
  await expect(page.locator('[data-outline]')).toContainText('Outline unavailable');
  await page.click('#save');
  await expect(page.getByRole('status')).toContainText('Saved revision 1 · My draft');
  await page.click('#help');
  await page.getByRole('searchbox').fill('hosted sample');
  await expect(page.locator('dialog a:visible')).toHaveCount(1);
});
