import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';
import { solidIntegration } from '@astrokjs/astro/solid';
import { appRoutes } from './src/publication.mjs';
import { okfIntegration } from '@astrokjs/astro';

export default defineConfig({
  output: 'static',
  site: process.env.ASTROK_SITE || 'http://127.0.0.1:4338',
  base: process.env.ASTROK_BASE || '/',
  trailingSlash: 'always',
  publicDir: '.generated/public',
  integrations: [
    solidIntegration(),
    okfIntegration({
      appRoutes,
      presentation: 'plain',
      graph: true,
      sqlite: false,
      deployment: true,
      search: true,
    }),
  ],
  vite: {
    // The browser entry uses document.createElement, unavailable in a dedicated worker.
    resolve: {
      alias: {
        'decode-named-character-reference': fileURLToPath(
          import.meta.resolve('decode-named-character-reference'),
        ),
      },
      dedupe: ['solid-js', '@solidjs/web', '@solidjs/signals'],
    },
  },
});
