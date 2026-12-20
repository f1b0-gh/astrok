import { test, expect } from '@playwright/test';

const navigation = (page) => page.getByRole('navigation', { name: 'Edition timeline' });
const cuts = (page) => navigation(page).getByRole('link');
async function enhanced(page) {
  await expect(navigation(page)).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('meta[http-equiv="content-security-policy" i]')).toHaveAttribute(
    'content',
    /script-src 'self'/,
  );
}
async function fits(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
}

for (const width of [390, 1280]) {
  test(`step_compare_rewind_with_keyboard at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto('/lab/');
    await enhanced(page);
    await expect(cuts(page)).toHaveText([
      'T 09:04:00 · K 09:04:05',
      'T 09:04:00 · K 09:12:00',
      'Compare',
    ]);
    const changed = page.locator('tr.changed');
    await expect(changed).toHaveCount(1);
    await expect(changed).toContainText('unknown');
    await expect(changed).toContainText('violated');
    await fits(page);
    await cuts(page).last().focus();
    await page.keyboard.press('ArrowLeft');
    await expect(cuts(page).nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await page.waitForURL('**/lab/after/#timeline');
    await enhanced(page);
    await expect(cuts(page).nth(1)).toBeFocused();
    await fits(page);
    const finding = page.locator('#claim-no_committed_write');
    const source = finding.getByRole('link', { name: 'Write result' });
    await source.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#write-result')).toBeVisible();
    await page.goBack();
    await enhanced(page);
    await cuts(page).nth(1).focus();
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/lab/before/#timeline');
    await enhanced(page);
    await expect(cuts(page).first()).toBeFocused();
    await expect(finding).toContainText('unknown');
    await page.reload();
    await enhanced(page);
    await expect(finding).toContainText('unknown');
    await fits(page);
    await page.goto('/ferry/');
    await enhanced(page);
    await expect(cuts(page)).toHaveText(['Revision 1', 'Revision 3', 'Compare']);
    await expect(page.getByText('Revision 6')).toHaveCount(0);
    await fits(page);
    expect(errors).toEqual([]);
  });
}

test('inspection_is_read_only', async ({ page, baseURL }) => {
  const requests = [];
  page.on('request', (request) => requests.push(request));
  await page.goto('/lab/before/');
  await enhanced(page);
  const observation = page.locator('#gap-write-result .observation').first();
  await observation.locator('summary').focus();
  await page.keyboard.press('Enter');
  await expect(observation.getByText(/Both match/)).toBeVisible();
  await observation
    .locator('summary')
    .evaluate((node) => (node.textContent = 'https://invalid.example/request'));
  await observation.locator('summary').click();
  await expect(observation).not.toHaveAttribute('open', '');
  // Both islands share the compiled Solid runtime. Their initial payload belongs
  // to this side of the comparison and contains no build paths or host records.
  expect(requests.filter((request) => request.url().includes('/_astro/web.'))).toHaveLength(1);
  expect(await page.content()).not.toMatch(
    /story-stage-|public\.json|pilot\.json|audit\.review|v42|grant gB/,
  );
  for (const request of requests) {
    expect(request.method()).toBe('GET');
    expect(new URL(request.url()).origin).toBe(new URL(baseURL).origin);
    expect(request.url()).not.toMatch(/\.wasm|worker/i);
    expect(['document', 'script', 'stylesheet', 'image']).toContain(request.resourceType());
  }
});

for (const mode of ['disabled', 'blocked']) {
  test.describe(`enhancements ${mode}`, () => {
    test.use({ javaScriptEnabled: mode !== 'disabled' });
    test('read, cite and compare directly', async ({ page }) => {
      if (mode === 'blocked') await page.route('**/*.js', (route) => route.abort());
      await page.goto('/ferry/');
      await cuts(page).first().click();
      await expect(navigation(page)).not.toHaveAttribute('data-ready', 'true');
      await expect(page.locator('#claim-porter')).toContainText('porter heard');
      await expect(page.locator('#claim-baker')).toContainText('baker saw');
      await page.locator('#claim-baker').getByRole('link', { name: 'Baker', exact: true }).click();
      await expect(page.locator('#baker')).toBeVisible();
      await page.goBack();
      await cuts(page).nth(1).click();
      await expect(page.locator('#claim-manifest')).toContainText('six patients');
    });
  });
}
