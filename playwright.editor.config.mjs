import { defineConfig, devices } from '@playwright/test';
import workspace from './playwright.astrok.config.mjs';

// Opt-in so the standard Chromium check still works without a WebKit download.
export default defineConfig({
  ...workspace,
  testMatch: ['astrok-browser.spec.mjs'],
  grep: /private editor|editor keeps|preview and search|optional outline|blocked workers/,
  use: { baseURL: workspace.use.baseURL, trace: 'retain-on-failure' },
  projects: [
    { name: 'phone', use: { ...devices['iPhone 13'] } },
    { name: 'tablet', use: { ...devices['iPad (gen 11) landscape'] } },
  ],
});
