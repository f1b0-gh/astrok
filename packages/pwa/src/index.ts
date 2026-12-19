import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import {
  loadDeployment,
  writeDeploymentManifest,
  type DeploymentFile,
} from '@astrokjs/astro/deployment';

export interface PwaOptions {
  namespace: string;
  manifestFile?: string;
  workerFile?: string;
  name: string;
  shortName: string;
  /** Routes are absolute deployment paths, including the base. */
  start: string;
  id?: string;
  themeColor: string;
  backgroundColor: string;
  icons: readonly { src: string; sizes: string; type: string }[];
  /** Review static files individually. The start page must be included. */
  include(file: Readonly<DeploymentFile>): boolean;
  /** When navigation to the uncached base fails, present this cached page. */
  offlinePage?: string;
}

/** Run after static publication. Use only a dedicated, trusted build directory. */
export async function writePwa(directory: string, options: PwaOptions) {
  const { namespace, manifestFile = 'app.webmanifest', workerFile = 'service-worker.js' } = options;
  if (
    !/^[a-z0-9_-]+$/i.test(namespace) ||
    !/^[a-z0-9_-]+\.webmanifest$/i.test(manifestFile) ||
    !/^[a-z0-9_-]+\.js$/i.test(workerFile)
  )
    throw new Error('Invalid PWA output name');
  const { base, routes } = await loadDeployment(directory);
  const manifestRoute = base + manifestFile;
  const workerRoute = base + workerFile;
  if (!options.name.trim() || !options.shortName.trim() || !options.icons.length)
    throw new Error('Missing application name or icons');
  const icons = options.icons.map(({ src, sizes, type }) => {
    const file = routes.get(src)?.file;
    if (
      !file ||
      !src.startsWith(base) ||
      !type.startsWith('image/') ||
      file.mime !== type ||
      !sizes
    )
      throw new Error('Invalid PWA icon ' + src);
    return { src, sizes, type };
  });
  const required = new Set(icons.map((icon) => icon.src));
  const selected = new Set<DeploymentFile>();
  for (const [path, { file }] of routes) {
    if (path === workerRoute || path === manifestRoute || selected.has(file)) continue;
    if (required.has(path) || options.include(file)) selected.add(file);
  }
  for (const path of [
    options.start,
    options.id ?? options.start,
    ...(options.offlinePage === undefined ? [] : [options.offlinePage]),
  ]) {
    const file = routes.get(path)?.file;
    if (!path.startsWith(base) || !file || file.mime !== 'text/html' || !selected.has(file))
      throw new Error('Expected an included HTML page ' + path);
  }
  if (options.offlinePage && [...selected].some((f) => f.routes.includes(base)))
    throw new Error('Offline fallback requires a network-only base page');
  const manifest = {
    name: options.name,
    short_name: options.shortName,
    id: options.id ?? options.start,
    start_url: options.start,
    scope: base,
    display: 'standalone',
    theme_color: options.themeColor,
    background_color: options.backgroundColor,
    icons,
  };
  const bytes = JSON.stringify(manifest) + '\n';
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const entries = [
    ...[...selected].map(({ routes, sha256 }) => ({ routes, sha256 })),
    { routes: [manifestRoute], sha256: hash(bytes) },
  ];
  const template = await readFile(new URL('../service-worker.js', import.meta.url), 'utf8');
  const config = { namespace, base, entries, offlinePage: options.offlinePage };
  const catalog = { ...config, version: hash(JSON.stringify(config) + template) };
  await writeFile(join(directory, manifestFile), bytes);
  await writeFile(
    join(directory, workerFile),
    'const catalog = ' + JSON.stringify(catalog) + ';\n' + template,
  );
  return writeDeploymentManifest(directory, base);
}

/** Configure after the integration which creates astrok-deployment.json. */
export function pwaIntegration(options: (base: string) => PwaOptions): AstroIntegration {
  return {
    name: '@astrokjs/pwa',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        const root = fileURLToPath(dir);
        const { base } = await loadDeployment(root);
        await writePwa(root, options(base));
      },
    },
  };
}
