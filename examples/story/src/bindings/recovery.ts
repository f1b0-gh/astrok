import { lstat, mkdtemp, open, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { decodeEdition, positionSchema, scopeSchema } from '@astrokjs/semantic';
import { z } from 'zod';
import { digest, paths, readExact, reserve, sizeOf } from '../build/inventory.js';

// The caller provides a private, independently reviewed manifest and a private
// local directory. Neither the stored manifest nor the current pointer grants access.
const manifest = z.strictObject({
  scope: scopeSchema,
  position: positionSchema,
  editionId: z.string().min(1),
  sourceRevision: z.string().min(1),
  hostBuild: z.string().min(1),
  renderer: z.string().min(1),
  files: z.record(
    z.string().regex(/^(?:story\.json|knowledge\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.md)$/),
    z.strictObject({ size: z.int().nonnegative(), digest: z.hash('sha256') }),
  ),
});
export type Release = z.output<typeof manifest>;

function check(valid: unknown): asserts valid {
  if (!valid) throw new Error('Unapproved recovery inventory');
}

function reviewed(input: Release) {
  const approval = manifest.parse(input);
  const names = Object.keys(approval.files).sort();
  check(approval.files['story.json'] && approval.files['knowledge/index.md']);
  const bytes = Buffer.from(JSON.stringify(approval));
  let size = bytes.length;
  for (const name of names) size = reserve(size, approval.files[name]!.size);
  return { approval, names, bytes, size, id: digest(bytes) };
}

function checkStory(approval: Release, bytes: Buffer) {
  const story = decodeEdition(bytes);
  check(
    story.editionId === approval.editionId &&
      isDeepStrictEqual(story.scope, approval.scope) &&
      isDeepStrictEqual(story.position, approval.position),
  );
  for (const source of story.sources)
    check(approval.files['knowledge/' + source.documentId + '.md']);
}

async function current(root: string) {
  try {
    const bytes = await readExact(join(root, 'current'), 64);
    return z.hash('sha256').parse(bytes.toString('utf8'));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return null;
    throw error;
  }
}

// Writers must use this local protocol. The exclusive lock protects the pointer
// comparison and the final rename. Incomplete copies never become current.
export async function publish(
  root: string,
  input: Release,
  files: ReadonlyMap<string, Buffer>,
  expected: string | null,
): Promise<string> {
  const { approval, names, bytes, id, size } = reviewed(input);
  check(isDeepStrictEqual([...files.keys()].sort(), names));
  check((await lstat(root)).isDirectory());
  const lock = join(root, '.writer');
  const writer = await open(lock, 'wx', 0o600);
  let advanced = false;
  try {
    if ((await current(root)) !== expected) throw new Error('Stale release pointer');
    const target = join(root, id);
    const existing = (await readdir(root)).includes(id);
    reserve(await sizeOf(root), existing ? 64 : size + 64);
    if (existing) {
      // A previous copy may have completed just before the pointer write failed.
      check(isDeepStrictEqual(await restore(root, approval), files));
    } else {
      const staging = await mkdtemp(join(root, '.pending-'));
      try {
        const copied = new Set<string>();
        for (const name of names) {
          const pin = approval.files[name]!;
          const source = files.get(name);
          check(source && source.length === pin.size);
          const data = Buffer.from(source);
          check(digest(data) === pin.digest);
          if (name === 'story.json') checkStory(approval, data);
          if (!copied.has(pin.digest)) {
            await writeFile(join(staging, pin.digest), data, { flag: 'wx', mode: 0o600 });
            copied.add(pin.digest);
          }
        }
        await writeFile(join(staging, 'release.json'), bytes, { flag: 'wx', mode: 0o600 });
        await rename(staging, target);
      } catch (error) {
        await rm(staging, { recursive: true, force: true });
        throw error;
      }
    }
    await writer.writeFile(id);
    await rename(lock, join(root, 'current'));
    advanced = true;
    return id;
  } finally {
    await writer.close();
    // Successful rename releases the lock. A later writer may already own the path.
    if (!advanced) await rm(lock, { force: true });
  }
}

export async function restore(root: string, input: Release): Promise<ReadonlyMap<string, Buffer>> {
  const { approval, names, bytes, id } = reviewed(input);
  const directory = join(root, id);
  check((await lstat(directory)).isDirectory());
  const objects = new Set(Object.values(approval.files).map((pin) => pin.digest));
  check(isDeepStrictEqual(await paths(directory), [...objects, 'release.json'].sort()));
  check((await readExact(join(directory, 'release.json'), bytes.length)).equals(bytes));
  const result = new Map<string, Buffer>();
  for (const name of names) {
    const pin = approval.files[name]!;
    const data = await readExact(join(directory, pin.digest), pin.size);
    check(digest(data) === pin.digest);
    if (name === 'story.json') checkStory(approval, data);
    result.set(name, data);
  }
  return result;
}
