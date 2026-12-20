import { createHash } from 'node:crypto';
import { generateHydrationScript } from '@solidjs/web';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rm } from 'node:fs/promises';
import { defineConfig } from 'astro/config';
import { okfIntegration } from '@astrokjs/astro';
import { solidIntegration } from '@astrokjs/astro/solid';
import { siteOptions } from './dist/build/policy.js';

// The Solid renderer supplies its own bootstrap outside Astro's script graph.
function hydrationHash() {
  const script = generateHydrationScript().match(/^<script>([\s\S]*?)<\/script>/)?.[1];
  if (!script) throw new Error('Unsupported Solid bootstrap');
  return 'sha256-' + createHash('sha256').update(script).digest('base64');
}

const project = import.meta.dirname;
const component = (name) => join(project, 'src/components', name + '.astro');

// Only the build command can supply a host-approved, isolated set of inputs.
export function storyConfig(reader, outDir) {
  const { directory, base, mode, views, delta } = reader;
  const publicDir = join(directory, 'public');
  const enhanced = mode !== 'static';
  const explore = mode === 'explore';
  const publications = views.map((view) =>
    okfIntegration({
      ...siteOptions(view),
      presentation: 'plain',
      publicDir: join(publicDir, view.prefix),
      graph: view.downloads,
      sqlite: view.downloads,
    }),
  );
  return defineConfig({
    root: project,
    configFile: false,
    logLevel: 'silent',
    output: 'static',
    trailingSlash: 'always',
    base,
    publicDir,
    outDir,
    cacheDir: join(directory, 'cache'),
    build: { inlineStylesheets: 'always' },
    security: {
      csp: {
        directives: [
          "default-src 'none'",
          "base-uri 'none'",
          "form-action 'none'",
          "connect-src 'self'",
          "worker-src 'self'",
        ],
        scriptDirective: {
          hashes: enhanced ? [hydrationHash()] : [],
          resources: explore ? ["'self'", "'wasm-unsafe-eval'"] : ["'self'"],
        },
      },
    },
    integrations: [
      ...publications,
      // Each OKF integration generated its own prefixed tree. Serve the common parent.
      {
        name: 'approved-story',
        hooks: {
          'astro:config:setup'({ updateConfig }) {
            updateConfig({ base, publicDir: pathToFileURL(publicDir + '/') });
          },
          async 'astro:build:generated'({ dir }) {
            for (const view of views)
              for (const tree of ['okf', 'graph']) {
                await rm(new URL(view.prefix + tree + '/.astrok-owned.json', dir), { force: true });
              }
          },
        },
      },
      enhanced && solidIntegration(),
    ],
    vite: {
      resolve: {
        alias: {
          'story:timeline': component(enhanced ? 'Interactive' : 'Navigation'),
          'story:exploration': component(explore ? 'Exploration' : 'Empty'),
        },
      },
      plugins: [
        {
          name: 'approved-story-pages',
          resolveId(id, _importer, options) {
            if (id === 'virtual:approved-story' && options.ssr) return '\0approved-story';
          },
          load(id) {
            if (id === '\0approved-story')
              return 'export default ' + JSON.stringify({ views, delta, base });
          },
        },
      ],
    },
  });
}
