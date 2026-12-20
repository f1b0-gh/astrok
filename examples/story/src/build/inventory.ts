import { createHash } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';

export const exportLimit = 64 * 1024 * 1024;

export function reserve(used: number, addition: number): number {
  if (
    ![used, addition].every((n) => Number.isSafeInteger(n) && n >= 0) ||
    used + addition > exportLimit
  )
    throw new Error(`Pilot export needs ${used + addition} bytes, capacity is ${exportLimit}`);
  return used + addition;
}

export function digest(data: string | Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

export async function paths(root: string): Promise<string[]> {
  const result: string[] = [];
  async function visit(name: string) {
    const path = resolve(root, name);
    const stat = await lstat(path);
    if (stat.isFile() && name) result.push(name);
    else if (stat.isDirectory()) {
      for (const child of await readdir(path)) await visit(name ? name + '/' + child : child);
    } else throw new Error('Expected only regular files in a directory');
  }
  await visit('');
  return result.sort();
}

export async function sizeOf(root: string): Promise<number> {
  let total = 0;
  for (const name of await paths(root))
    total = reserve(total, (await lstat(join(root, name))).size);
  return total;
}

// Use a bounded descriptor read. A concurrent rename cannot change the approved bytes.
export async function readExact(path: string, size: number): Promise<Buffer> {
  reserve(0, size);
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size !== size) throw new Error('File size changed');
    const data = Buffer.alloc(size + 1);
    let offset = 0;
    while (offset < data.length) {
      const { bytesRead } = await handle.read(data, offset, data.length - offset);
      if (!bytesRead) break;
      offset += bytesRead;
    }
    if (offset !== size) throw new Error('Short or oversized read');
    return data.subarray(0, size);
  } finally {
    await handle.close();
  }
}

export async function inventory(root: string): Promise<ReadonlyMap<string, string>> {
  const result = new Map<string, string>();
  for (const name of await paths(root)) {
    const path = join(root, name);
    result.set(name, digest(await readExact(path, (await lstat(path)).size)));
  }
  return result;
}
