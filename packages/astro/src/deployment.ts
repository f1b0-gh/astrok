import { createHash } from 'node:crypto';
import { readFile, readdir, realpath, writeFile, rename, rm } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { parse, type DefaultTreeAdapterMap } from 'parse5';
import { z } from 'zod';
import { normalizeBase } from '@astrokjs/okf/site';

const name = 'astrok-deployment.json';
const types = new Map(
  Object.entries({
    '.html': 'text/html',
    '.js': 'text/javascript',
    '.mjs': 'text/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.webmanifest': 'application/manifest+json',
    '.md': 'text/markdown',
    '.txt': 'text/plain',
    '.xml': 'application/xml',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.ico': 'image/x-icon',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.wasm': 'application/wasm',
    '.pdf': 'application/pdf',
  }),
);
const artifact = z.strictObject({
  path: z.string(),
  bytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const file = artifact.extend({
  routes: z.array(z.string()),
  mime: z.string(),
  scripts: z.array(z.string().regex(/^sha256-[A-Za-z0-9+/]{43}=$/)),
  variants: z.strictObject({ br: artifact.optional(), gzip: artifact.optional() }).optional(),
});
const inventory = z.strictObject({
  format: z.literal('astrok-deployment'),
  version: z.literal(1),
  base: z.string(),
  files: z.array(file),
});
export type DeploymentManifest = z.infer<typeof inventory>;
export type DeploymentFile = z.infer<typeof file>;

function publicType(path: string): string | undefined {
  const parts = path.split('/');
  const excluded =
    parts.some((part) => !part || part.startsWith('.') || /[\\?#\0]/.test(part)) ||
    /^(?:api|local|private|src|node_modules|_server)(?:\/|$)/i.test(path) ||
    /(?:^|\/)(?:package(?:-lock)?|tsconfig|astrok-deployment|manifest\.vite)\.json$/i.test(path);
  return excluded ? undefined : types.get(extname(path).toLowerCase());
}
function basePath(value: string): string {
  const base = normalizeBase(value);
  if (/[%\s\x00-\x1F]/.test(base)) throw new Error('Invalid deployment base');
  return base;
}
function routesFor(path: string, base: string): string[] {
  const route = base + path.split('/').map(encodeURIComponent).join('/');
  const routes = [route];
  if (route.endsWith('/index.html')) {
    const directory = route.slice(0, -'index.html'.length);
    routes.push(directory);
    if (directory !== '/') routes.push(directory.slice(0, -1));
  }
  if (routes.some((url) => /^\/api(?:\/|$)/.test(url))) throw new Error('Reserved API route');
  return routes.sort();
}
function inlineScripts(html: string): string[] {
  const hashes = new Set<string>();
  function visit(node: DefaultTreeAdapterMap['node']): void {
    if (
      'tagName' in node &&
      node.tagName === 'script' &&
      !node.attrs.some((a) => a.name === 'src')
    ) {
      const source = node.childNodes.map((n) => ('value' in n ? n.value : '')).join('');
      if (source) hashes.add('sha256-' + createHash('sha256').update(source).digest('base64'));
    }
    if ('childNodes' in node) node.childNodes.forEach(visit);
  }
  visit(parse(html));
  return [...hashes].sort();
}
function fingerprint(path: string, bytes: Buffer) {
  return { path, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
}

/** Run after every emitter, including optional compression, on a dedicated static output tree. */
export async function writeDeploymentManifest(
  directory: string,
  base = '/',
): Promise<DeploymentManifest> {
  base = basePath(base);
  const files: DeploymentFile[] = [];
  const paths = new Set<string>();
  async function scan(prefix: string): Promise<void> {
    for (const entry of await readdir(join(directory, prefix), { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const path = prefix + entry.name;
      if (entry.isDirectory()) await scan(path + '/');
      if (entry.isFile()) paths.add(path);
    }
  }
  await scan('');
  for (const path of [...paths].sort()) {
    const mime = publicType(path);
    if (!mime) continue;
    const body = await readFile(join(directory, path));
    const variants: NonNullable<DeploymentFile['variants']> = {};
    for (const [encoding, suffix] of [
      ['br', '.br'],
      ['gzip', '.gz'],
    ] as const) {
      if (paths.has(path + suffix))
        variants[encoding] = fingerprint(
          path + suffix,
          await readFile(join(directory, path + suffix)),
        );
    }
    files.push({
      ...fingerprint(path, body),
      routes: routesFor(path, base),
      mime,
      scripts: mime === 'text/html' ? inlineScripts(body.toString('utf8')) : [],
      ...(Object.keys(variants).length ? { variants } : {}),
    });
  }
  const result: DeploymentManifest = { format: 'astrok-deployment', version: 1, base, files };
  const temp = join(directory, '.' + name + '.tmp');
  await writeFile(temp, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' });
  try {
    await rename(temp, join(directory, name));
  } finally {
    await rm(temp, { force: true });
  }
  return result;
}

/** Load only the declared identity representations. The manifest is trusted build metadata. */
export async function loadDeployment(directory: string): Promise<{
  base: string;
  routes: ReadonlyMap<string, { file: DeploymentFile; body: Buffer }>;
}> {
  const root = await realpath(directory);
  const manifest = inventory.parse(JSON.parse(await readFile(join(root, name), 'utf8')));
  const base = basePath(manifest.base);
  const routes = new Map<string, { file: DeploymentFile; body: Buffer }>();
  for (const file of manifest.files) {
    const path = join(root, file.path);
    if (
      publicType(file.path) !== file.mime ||
      JSON.stringify(file.routes) !== JSON.stringify(routesFor(file.path, base)) ||
      (await realpath(path)) !== path
    )
      throw new Error('Invalid public file ' + file.path);
    const body = await readFile(path);
    if (file.bytes !== body.length || file.sha256 !== fingerprint(file.path, body).sha256)
      throw new Error('Build digest mismatch for ' + file.path);
    for (const url of file.routes) {
      if (routes.has(url)) throw new Error('Duplicate public route ' + url);
      routes.set(url, { file, body });
    }
  }
  return { base, routes };
}
