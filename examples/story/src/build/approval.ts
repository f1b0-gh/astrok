import { readFileSync } from 'node:fs';
import { lstat, readdir, realpath } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { normalizeBase } from '@astrokjs/okf/site';
import { scopeSchema, positionSchema } from '@astrokjs/semantic';
import { z } from 'zod';
import { digest, readExact } from './inventory.js';

const pin = z.strictObject({
  editionId: z.string(),
  scope: scopeSchema,
  position: positionSchema,
  files: z.record(
    z.string().regex(/^(public\.json|knowledge\/[a-z-]+\.md)$/),
    z.strictObject({ size: z.int().nonnegative(), digest: z.hash('sha256') }),
  ),
});
const pilot = z
  .strictObject({
    renderer: z.literal('story-astro/1'),
    modes: z.array(z.enum(['static', 'enhance', 'explore'])),
    downloads: z.array(z.string()),
    cases: z.record(
      z.string(),
      z.strictObject({
        pairs: z.array(z.tuple([z.string(), z.string()])),
        cuts: z.record(z.string(), pin),
      }),
    ),
  })
  .parse(
    JSON.parse(
      readFileSync(new URL('../../fixtures/approvals/pilot.json', import.meta.url), 'utf8'),
    ),
  );

export interface ApprovedSelection {
  caseId: string;
  cuts: readonly string[];
  mode?: 'static' | 'enhance' | 'explore';
  downloads?: boolean;
  base?: string;
  fixtureRoot?: string;
  workspace?: string;
}

function check(ok: unknown): asserts ok {
  if (!ok) throw new Error('No matching story approval');
}

// Only the selected records participate. An unrelated reviewed release cannot change this key.
export function approvalKey(selection: ApprovedSelection): string {
  const { caseId, cuts, base = '/', mode = 'static', downloads = false } = selection;
  const record = Object.hasOwn(pilot.cases, caseId) ? pilot.cases[caseId] : undefined;
  return digest(
    JSON.stringify([
      caseId,
      cuts,
      base,
      mode,
      downloads,
      pilot.renderer,
      pilot.modes.includes(mode),
      downloads ? pilot.downloads : [],
      record?.pairs.some((pair) => isDeepStrictEqual(pair, cuts)),
      cuts.map((id) => record?.cuts?.[id]),
    ]),
  );
}

// These pins belong to the demonstration host, independent of the selected input tree.
export async function authorize(selection: ApprovedSelection) {
  const { caseId, cuts, mode = 'static', downloads = false } = structuredClone(selection);
  const base = normalizeBase(selection.base);
  check(Array.isArray(cuts) && typeof caseId === 'string');
  check(/^\/(?:[A-Za-z0-9._-]+\/)*$/.test(base));
  check(pilot.modes.includes(mode) && typeof downloads === 'boolean');
  check(Object.hasOwn(pilot.cases, caseId));
  const record = pilot.cases[caseId];
  check(
    record && (cuts.length === 1 || record.pairs.some((pair) => isDeepStrictEqual(pair, cuts))),
  );
  const fixtureRoot = selection.fixtureRoot ?? resolve(import.meta.dirname, '../../fixtures');
  const snapshots = [];
  for (const id of cuts) {
    check(typeof id === 'string' && Object.hasOwn(record.cuts, id));
    const approved = record.cuts[id];
    check(approved && approved.editionId === id && approved.scope.caseId === caseId);
    const root = resolve(fixtureRoot, caseId, id);
    const files = new Map<string, Buffer>();
    try {
      check((await realpath(root)) === root);
      check(isDeepStrictEqual((await readdir(root)).sort(), ['knowledge', 'public.json']));
      const knowledge = join(root, 'knowledge');
      check((await lstat(knowledge)).isDirectory());
      const filesInCut = [
        'public.json',
        ...(await readdir(knowledge)).map((name) => 'knowledge/' + name),
      ];
      check(isDeepStrictEqual(filesInCut.sort(), Object.keys(approved.files).sort()));
      for (const [name, expected] of Object.entries(approved.files)) {
        const data = await readExact(join(root, name), expected.size);
        check(digest(data) === expected.digest);
        files.set(name, data);
      }
    } catch {
      // A private extra filename, path or parse error must never reach diagnostics.
      throw new Error('Input differs from story approval');
    }
    const data = files.get('public.json');
    check(data);
    const report = JSON.parse(data.toString('utf8'));
    check(
      report.editionId === id &&
        report.synthetic === true &&
        isDeepStrictEqual(report.scope, approved.scope) &&
        isDeepStrictEqual(report.position, approved.position),
    );
    snapshots.push({ id, files, report });
  }
  return { snapshots, mode, base, downloads, extra: downloads ? pilot.downloads : [] };
}
