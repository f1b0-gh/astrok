import { defineConfig } from '@playwright/test';
const baseURL = 'http://127.0.0.1:4372';
export default defineConfig({
  testDir: 'examples/story/tests',
  testMatch: '*.spec.mjs',
  workers: 1,
  timeout: 60000,
  expect: { timeout: 12000 },
  use: { baseURL, trace: 'retain-on-failure' },
  outputDir: 'test-results/story',
  projects: [
    {
      name: 'chromium',
      use: { browserName: 'chromium', launchOptions: { executablePath: process.env.CHROME_PATH } },
    },
    {
      name: 'webkit',
      use: { browserName: 'webkit', launchOptions: { executablePath: process.env.WEBKIT_PATH } },
    },
  ],
  webServer: {
    command: 'node scripts/serve-story.mjs',
    url: baseURL + '/ferry/',
    timeout: 240000,
    reuseExistingServer: false,
  },
});
