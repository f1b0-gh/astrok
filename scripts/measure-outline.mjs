import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile } from 'node:fs/promises';

// Runs in the built editor. Observe the actual highlighted text so an old
// result or a worker error cannot count as fast feedback.
async function measure() {
  const panel = document.querySelector('#structure');
  const input = document.querySelector('textarea');
  const output = panel.querySelector('[data-outline]');
  function sample(source, action) {
    return new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => {
        if (output.querySelector('pre')?.textContent !== source) return;
        observer.disconnect();
        const domMs = performance.now() - start;
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            clearTimeout(timer);
            resolve({ domMs, twoFramesMs: performance.now() - start });
          }),
        );
      });
      const timer = setTimeout(() => {
        observer.disconnect();
        reject(Error('No matching outline and rendering opportunity within 10 seconds'));
      }, 10000);
      observer.observe(output, { childList: true, subtree: true, characterData: true });
      const start = performance.now();
      action();
    });
  }
  function edit(source) {
    input.value = source;
    return sample(source, () => input.dispatchEvent(new Event('input', { bubbles: true })));
  }

  const cold = await sample(input.value, () => panel.querySelector('summary').click());
  const paragraph = 'Watch for fire and wind. '.repeat(11);
  const section = '## Lesson 🌱\n\n' + paragraph + '\n\n~~~rust\nlet n = 2;\n~~~\n\n';
  const edits = [
    'new',
    'new🌲',
    'new🌱',
    'new',
    '~~~rust\nlet x =',
    '~~~rust\nlet x = 1;\n~~~',
    'new',
    '',
  ];
  const drafts = [];
  for (const count of [10, 160]) {
    const source = section.repeat(count);
    const paste = await edit(source);
    const samples = [];
    for (let i = 0; i < 3; i++)
      for (const suffix of edits) samples.push(await edit(source + suffix));
    const times = samples.map((s) => s.twoFramesMs).sort((a, b) => a - b);
    const percentile = (p) => times[Math.ceil(times.length * p) - 1];
    drafts.push({
      bytes: new TextEncoder().encode(source).length,
      paste,
      medianMs: percentile(0.5),
      p95Ms: percentile(0.95),
      samples,
    });
  }
  return { cold, drafts };
}

const port = '4366';
const server = spawn(process.execPath, ['examples/workspace/fixture.mjs'], {
  env: { ...process.env, PORT: port, ASTROK_BASE: '/' },
  stdio: ['ignore', 'pipe', 'inherit'],
});
const results = [];
try {
  await Promise.race([
    once(server.stdout, 'data'),
    once(server, 'exit').then(() => {
      throw Error('Editor fixture failed to start');
    }),
  ]);
  for (const width of [1280, 390]) {
    const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
    try {
      const page = await browser.newPage({
        viewport: { width, height: 844 },
        isMobile: width === 390,
        hasTouch: width === 390,
      });
      await page.goto('http://127.0.0.1:' + port + '/editor/');
      await page.waitForSelector('#save:enabled');
      await page.locator('textarea').fill('# Initial');
      await page.waitForFunction(
        () => document.querySelector('#preview')?.textContent === 'Initial',
      );
      await page.locator('#structure').scrollIntoViewIfNeeded();
      const profile = await page.evaluate(measure);
      results.push({ chromium: browser.version(), width, ...profile });
      console.log(
        width,
        profile.drafts.map(({ bytes, medianMs, p95Ms }) => ({ bytes, medianMs, p95Ms })),
      );
    } finally {
      await browser.close();
    }
  }
  await mkdir('harness', { recursive: true });
  await writeFile('harness/outline.json', JSON.stringify(results, null, 2) + '\n');
} finally {
  server.kill();
}
