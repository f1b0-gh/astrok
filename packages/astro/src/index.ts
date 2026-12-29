import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { AstroIntegration } from 'astro';
import { z } from 'zod';
import {
  type PublicationPolicy as SitePolicy,
  generateSite,
  isAppRoute,
  normalizeBase,
  assertOwnedDirectory,
  assertDisjointDirectories,
} from '@astrokjs/okf/site';

export interface PublicationPolicy extends SitePolicy {}
/** Framework options are strict; canonical OKF metadata remains opaque/preserved. */
export const okfOptionsSchema = z.strictObject({
  root: z.string().min(1).optional(),
  docsDir: z.string().min(1).optional(),
  publicDir: z.string().min(1).optional(),
  base: z
    .string()
    .refine((value) => {
      try {
        normalizeBase(value);
        return true;
      } catch {
        return false;
      }
    }, 'Expected an absolute URL path without traversal')
    .optional(),
  policy: z.custom<PublicationPolicy>((value) => typeof value === 'function').optional(),
  includeDrafts: z.boolean().default(false),
  includeAsset: z
    .custom<(path: string) => boolean>((value) => typeof value === 'function')
    .optional(),
  appRoutes: z
    .array(z.string().refine(isAppRoute, 'Expected an absolute app pathname'))
    .default([]),
  search: z.boolean().default(false),
  deployment: z.boolean().default(false),
  graph: z.boolean().default(false),
  strictLinks: z.boolean().default(true),
  sqlite: z.boolean().optional(),
  presentation: z.enum(['plain', 'starlight']).default('starlight'),
});
export type OkfOptions = z.input<typeof okfOptionsSchema>;
export type ResolvedOkfOptions = z.output<typeof okfOptionsSchema>;

export function okfIntegration(options: OkfOptions = {}): AstroIntegration {
  const parsed = okfOptionsSchema.parse(options);
  let deploymentBase = '/';
  let generatedPublicDir: string | undefined;
  return {
    name: '@astrokjs/astro',
    hooks: {
      'astro:build:done': async ({ dir }) => {
        if (!parsed.deployment) return;
        const { writeDeploymentManifest } = await import('./deployment.js');
        await writeDeploymentManifest(fileURLToPath(dir), deploymentBase);
      },
      'astro:build:generated': async ({ dir }) => {
        const outputDir = fileURLToPath(dir);
        if (path.resolve(outputDir) === generatedPublicDir) {
          throw new Error('Astro build output must differ from the generated public directory');
        }
        const { readFile, unlink } = await import('node:fs/promises');
        // Astro has copied public assets. Remove only our bookkeeping copies;
        // source markers remain in place to authorize subsequent generations.
        for (const name of ['okf', ...(parsed.graph ? ['graph'] : [])]) {
          const marker = path.join(outputDir, name, '.astrok-owned.json');
          let value: string;
          try {
            value = await readFile(marker, 'utf8');
          } catch (error) {
            if (error instanceof Error && 'code' in error && error.code === 'ENOENT') continue;
            throw error;
          }
          if (value === '{"owner":"@astrok/okf","version":1}\n') await unlink(marker);
        }
      },
      'astro:config:setup': async ({ config, updateConfig, logger }) => {
        const project = fileURLToPath(config.root);
        const root = path.resolve(project, parsed.root ?? 'knowledge');
        const publicDir = path.resolve(
          project,
          parsed.publicDir ??
            (parsed.presentation === 'plain'
              ? fileURLToPath(config.publicDir)
              : '.generated/public'),
        );
        generatedPublicDir = publicDir;
        const docsDir = path.resolve(project, parsed.docsDir ?? 'src/content/docs');
        const base = normalizeBase(parsed.base ?? config.base);
        deploymentBase = base;
        await assertDisjointDirectories([
          path.join(publicDir, 'okf'),
          ...(parsed.presentation === 'starlight' ? [docsDir] : []),
          ...(parsed.graph ? [path.join(publicDir, 'graph')] : []),
        ]);
        // Astro's base controls the actual served routes as well as emitted links.
        if (parsed.base !== undefined && normalizeBase(config.base) !== base)
          updateConfig({ base });
        async function generate(): Promise<void> {
          // Graph publication also owns llms.txt at the public root. Claim the
          // graph directory first, so an unrelated graph tree is never overwritten.
          if (parsed.graph) {
            const { access, readFile } = await import('node:fs/promises');
            const marker = path.join(publicDir, 'graph/.astrok-owned.json');
            const guideExists = await access(path.join(publicDir, 'llms.txt')).then(
              () => true,
              () => false,
            );
            const hasOwner = await readFile(marker, 'utf8').then(
              (value) => value === '{"owner":"@astrok/okf","version":1}\n',
              () => false,
            );
            if (guideExists && !hasOwner)
              throw new Error('Generated llms.txt ownership is required before replacement');
            await assertOwnedDirectory(root, path.join(publicDir, 'graph'), false);
          }
          const bundle = await generateSite({
            root,
            docsDir,
            publicDir,
            base,
            presentation: parsed.presentation,
            strictLinks: parsed.strictLinks,
            search: parsed.search,
            includeDrafts: parsed.includeDrafts,
            appRoutes: parsed.appRoutes,
            ...(parsed.includeAsset ? { includeAsset: parsed.includeAsset } : {}),
            ...(parsed.policy ? { policy: parsed.policy } : {}),
          });
          if (parsed.graph) {
            await assertOwnedDirectory(root, path.join(publicDir, 'graph'), true);
            const { publishIndex } = await import('@astrokjs/okf/graph');
            await publishIndex({
              root,
              publicDir,
              bundle,
              sqlite: parsed.sqlite ?? process.env.OKF_SQLITE === '1',
              base,
            });
          }
          for (const warning of bundle.warnings) logger.warn(warning);
          logger.info(`Generated ${bundle.documents.length} OKF documents.`);
        }
        await generate();
        updateConfig({
          publicDir: pathToFileURL(publicDir + path.sep),
          vite: {
            plugins: [
              {
                name: 'watch-okf-sources',
                configureServer(server) {
                  server.watcher.add(root);
                  let queue = Promise.resolve();
                  let generationFailed = false;
                  const onChange = (_event: string, file: string): void => {
                    const relative = path.relative(root, path.resolve(file));
                    if (
                      relative.startsWith('..' + path.sep) ||
                      relative === '..' ||
                      path.isAbsolute(relative)
                    )
                      return;
                    queue = queue
                      .then(async () => {
                        await generate();
                        if (generationFailed) {
                          generationFailed = false;
                          // Restoring identical source writes no files, but must clear the overlay.
                          server.ws.send({ type: 'full-reload' });
                        }
                      })
                      .catch((error: unknown) => {
                        generationFailed = true;
                        const message = error instanceof Error ? error.message : String(error);
                        logger.error(message);
                        server.ws.send({ type: 'error', err: { message, stack: '' } });
                      });
                  };
                  server.watcher.on('all', onChange);
                  const close = (): void => {
                    server.watcher.off('all', onChange);
                  };
                  server.httpServer?.once('close', close);
                  // Vite's watcher also closes in middleware mode without an HTTP server.
                  server.watcher.once('close', close);
                },
              },
            ],
          },
        });
      },
    },
  };
}
export default okfIntegration;
