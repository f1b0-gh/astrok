import { test, expect } from '@playwright/test';

test.describe('worker', () => {
  test('no module until Explore, then follow the native witness links', async ({ page }) => {
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage;
      window.walkTimes = [];
      Worker.prototype.postMessage = function (message, ...args) {
        if (message.task === 'story.walk.v1') {
          const start = performance.now();
          this.addEventListener('message', () => window.walkTimes.push(performance.now() - start), {
            once: true,
          });
        }
        return post.call(this, message, ...args);
      };
    });
    const requests = [];
    const workers = [];
    const errors = [];
    page.on('request', (req) => {
      if (req.url().endsWith('.wasm')) requests.push(req.url());
    });
    page.on('worker', (w) => workers.push(w.url()));
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('/ferry/after/');
    await expect(page.locator('#timeline')).toHaveAttribute('data-ready', 'true');
    expect(workers).toHaveLength(0);
    expect(requests).toHaveLength(0);
    const explorer = page.getByRole('region', { name: 'Explore evidence' });
    const start = Date.now();
    await explorer.getByRole('button', { name: 'Explore' }).click();
    const status = explorer.getByRole('status');
    try {
      await expect(status).toContainText('4 connections');
    } finally {
      console.log('Explore', Date.now() - start, 'ms', workers, requests, errors);
    }
    expect(workers).toHaveLength(1);
    expect(requests).toHaveLength(1);
    await explorer.getByLabel('Direction').selectOption('in');
    await explorer.getByLabel('Relationship').selectOption('scene:challenges');
    await explorer.getByRole('button').click();
    await expect(status).toContainText('2 connections');
    await expect(explorer.locator('.connection a:nth-child(3)')).toHaveText(['baker', 'manifest']);
    // Alternate distinct result counts so that a previous render cannot satisfy the wait.
    for (let i = 0; i < 20; i++) {
      const filtered = i % 2 !== 0;
      await explorer.getByLabel('Relationship').selectOption(filtered ? 'scene:challenges' : '');
      await explorer.getByRole('button').click();
      await expect(status).toContainText(filtered ? '2 connections' : '3 connections');
    }
    const [cold, ...warm] = await page.evaluate(() => window.walkTimes);
    expect(warm).toHaveLength(21);
    warm.sort((a, b) => a - b);
    console.log('Worker round trip in ms', { cold, p95: warm[Math.ceil(warm.length * 0.95) - 1] });
    expect(workers).toHaveLength(1);
    await explorer.getByRole('link', { name: 'Source', exact: true }).first().click();
    await expect(page).toHaveURL(/#source-baker-account$/);
    expect(errors).toEqual([]);
  });
  test('missing WASM keeps the first report readable', async ({ page }) => {
    await page.route('**/*.wasm', (r) => r.abort());
    await page.goto('/ferry/before/');
    await expect(page.locator('#timeline')).toHaveAttribute('data-ready', 'true');
    await page.getByRole('button', { name: 'Explore' }).click();
    await expect(page.locator('.explorer [role="status"]')).toContainText('unavailable');
    await expect(page.locator('#claim-porter')).toBeVisible();
    await expect(page.locator('#claim-manifest')).toHaveCount(0);
  });
  test('late_reply_after_scope_change', async ({ page }) => {
    let release;
    const paused = new Promise((r) => {
      release = r;
    });
    await page.route('**/*.wasm', async (route) => {
      await paused;
      await route.continue().catch(() => {});
    });
    await page.goto('/ferry/after/');
    await expect(page.locator('#timeline')).toHaveAttribute('data-ready', 'true');
    const request = page.waitForRequest('**/*.wasm');
    await page.getByRole('button', { name: 'Explore' }).click();
    await request;
    await page.goto('/ferry/before/');
    release();
    await expect(page.locator('#timeline')).toHaveAttribute('data-ready', 'true');
    await page.getByRole('button', { name: 'Explore' }).click();
    await expect(page.locator('.explorer [role="status"]')).toContainText('3 connections');
    await expect(page.locator('.explorer')).not.toContainText('manifest');
  });
});
