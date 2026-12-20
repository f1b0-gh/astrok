import {
  cp,
  lstat,
  mkdir,
  mkdtempDisposable,
  open,
  readFile,
  readdir,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { build } from 'astro';
import { physicalPath } from '@astrokjs/okf/graph';
import { assertDisjointDirectories } from '@astrokjs/okf/site';
import { storyConfig } from '../examples/story/astro.config.mjs';
import { digest, inventory, reserve, sizeOf } from '../examples/story/dist/build/inventory.js';
import { approvalKey } from '../examples/story/dist/build/approval.js';
import { prepare } from '../examples/story/dist/build/stage.js';

const project = resolve(import.meta.dirname, '../examples/story');
const defaultOut = join(project, 'build');
// Budget all temporary copies of the pinned fixtures, two 1 MiB editions,
// optional indexes and final assets before allowing the renderer to write.
const buildReservation = 12 * 1024 * 1024;

async function exists(path) {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

// The marker is private. A moved or recreated directory is a different owner,
// even if the caller points at a workspace that already contains this basename.
async function identity(path) {
  const stat = await lstat(path, { bigint: true });
  if (!stat.isDirectory()) throw new Error('Refusing to replace an unmanaged story directory');
  return [stat.dev, stat.ino, stat.birthtimeNs].join('-');
}

async function checkOwner(path, expected) {
  if ((await identity(path)) !== expected)
    throw new Error('Refusing to replace an unmanaged story directory');
}

function verifyOutputs(reader, files) {
  const expected = new Set(reader.outputs);
  for (const name of files.keys()) {
    if (expected.delete(name)) continue;
    if (reader.mode !== 'static' && /^_astro\/(Timeline|solid-client|web)\.[\w-]+\.js$/.test(name))
      continue;
    if (
      reader.mode === 'explore' &&
      /^_astro\/(Explorer|explore|story\.worker)[.-][\w-]+\.js$/.test(name)
    )
      continue;
    if (reader.mode === 'explore' && /^_astro\/astrok_semantic_bg-[\w-]+\.wasm$/.test(name))
      continue;
    throw new Error('Unapproved story output');
  }
  if (expected.size) throw new Error('Missing story output');
  for (const view of reader.views) {
    for (const [name, hash] of Object.entries(view.documents))
      if (files.get(view.prefix + 'okf/' + name) !== hash)
        throw new Error('Published Markdown differs from approval');
  }
}

export async function buildStory({ out = defaultOut, ...selection }) {
  selection = structuredClone(selection);
  out = resolve(out);
  out = join(await physicalPath(dirname(out)), basename(out));
  const workspace = resolve(selection.workspace ?? join(dirname(out), '.generated', 'story'));
  await assertDisjointDirectories([
    out,
    workspace,
    selection.fixtureRoot ?? join(project, 'fixtures'),
  ]);
  await mkdir(workspace, { recursive: true, mode: 0o700 });
  const owner = digest(out);
  const marker = join(workspace, owner + '.json');
  const previous = join(workspace, owner + '.previous');
  const key = approvalKey(selection);
  const lock = await open(join(workspace, 'writer'), 'wx');
  try {
    const existing = await exists(out);
    const prior = (await exists(marker)) ? JSON.parse(await readFile(marker, 'utf8')) : null;
    if (prior && prior.directory !== out) throw new Error('Invalid story owner');
    let original = null;
    if (existing) {
      if (prior) await checkOwner(out, prior.identity);
      else if ((await readdir(out)).length)
        throw new Error('Refusing to replace an unmanaged story directory');
      original = await identity(out);
    }
    if (await exists(previous)) await checkOwner(previous, prior?.identity);
    if (existing && prior && prior.key !== key) {
      // A narrower authorization withdraws the old tree even on a failed build.
      await rename(out, previous);
      original = null;
    }
    let used = await sizeOf(workspace);
    for (const name of await readdir(workspace)) {
      if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
      const state = JSON.parse(await readFile(join(workspace, name), 'utf8'));
      const directory = state.directory;
      if (
        typeof directory !== 'string' ||
        directory !== resolve(directory) ||
        digest(directory) + '.json' !== name
      )
        throw new Error('Invalid story owner');
      if (await exists(directory)) {
        await checkOwner(directory, state.identity);
        used = reserve(used, await sizeOf(directory));
      }
    }
    reserve(used, buildReservation);
    const reader = await prepare({ ...selection, workspace });
    try {
      // Astro falls back to a shared .astro/.prerender for destinations outside
      // the checkout. Render privately under the project even for external exports.
      await mkdir(join(project, '.generated'), { recursive: true, mode: 0o700 });
      await using render = await mkdtempDisposable(join(project, '.generated', 'render-'));
      const built = join(render.path, 'site');
      await build(storyConfig(reader, built));
      const fresh = join(reader.directory, 'site');
      const charge = await sizeOf(built);
      if (2 * charge + (await sizeOf(reader.directory)) > buildReservation)
        throw new Error('Pilot build exceeded its reservation');
      await cp(built, fresh, { recursive: true });
      const files = await inventory(fresh);
      verifyOutputs(reader, files);

      const archive = join(workspace, owner + '.editions');
      const rollback = join(reader.directory, 'old');
      const next = join(reader.directory, 'owner.json');
      await writeFile(
        next,
        JSON.stringify({ directory: out, key, identity: await identity(fresh) }),
        { flag: 'wx' },
      );
      if (original !== null) {
        await checkOwner(out, original);
        if (!prior && (await readdir(out)).length)
          throw new Error('Refusing to replace an unmanaged story directory');
        await rename(out, rollback);
      } else if (await exists(out)) throw new Error('Story destination changed during build');
      const oldArchive = join(reader.directory, 'old-editions');
      const editions = join(reader.directory, 'editions');
      const hadArchive = await exists(archive);
      let archived = false;
      let published = false;
      try {
        if (hadArchive) await rename(archive, oldArchive);
        await rename(editions, archive);
        archived = true;
        await rename(fresh, out);
        published = true;
        await rename(next, marker);
      } catch (error) {
        if (published) await rename(out, fresh);
        if (archived) await rename(archive, editions);
        if (await exists(oldArchive)) await rename(oldArchive, archive);
        if (original !== null) await rename(rollback, out);
        throw error;
      }
      if (await exists(previous)) {
        await checkOwner(previous, prior?.identity);
        await rm(previous, { recursive: true });
      }
      return files;
    } finally {
      await reader.dispose();
    }
  } finally {
    await lock.close();
    await rm(join(workspace, 'writer'));
  }
}

function argumentsForBuild() {
  const { values, positionals } = parseArgs({
    options: {
      case: { type: 'string' },
      view: { type: 'string' },
      compare: { type: 'string' },
      base: { type: 'string' },
      out: { type: 'string' },
      enhance: { type: 'boolean' },
      explore: { type: 'boolean' },
      downloads: { type: 'boolean' },
    },
    allowPositionals: true,
  });
  if (
    !values.case ||
    (values.view !== undefined) === (values.compare !== undefined) ||
    positionals.length !== (values.compare === undefined ? 0 : 1)
  )
    throw new Error('Expected --case CASE with --view CUT or --compare BEFORE AFTER');
  return {
    caseId: values.case,
    cuts: values.view !== undefined ? [values.view] : [values.compare, ...positionals],
    mode: values.explore ? 'explore' : values.enhance ? 'enhance' : 'static',
    downloads: values.downloads,
    base: values.base || process.env.ASTROK_BASE || '/',
    out: values.out,
  };
}

if (import.meta.main) {
  const files = await buildStory(argumentsForBuild());
  console.log(`Published ${files.size} story files.`);
}
