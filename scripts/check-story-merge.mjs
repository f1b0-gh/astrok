import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual as equal } from 'node:util';
import { decodeEdition, parseEdition } from '@astrokjs/semantic';

function rows(edition) {
  const values = new Map();
  const add = (kind, id, value) => values.set(kind + ':' + id, { kind, id, value });
  for (const claim of edition.claims) {
    add('claim', claim.id, claim);
    add(
      'links',
      claim.id,
      edition.links.filter((link) => link.from === claim.id),
    );
  }
  for (const anchor of edition.anchors) add('anchor', anchor.id, anchor);
  for (const edge of edition.gamma) add('gamma', edge.edgeId, edge);
  for (const source of edition.sources) {
    if (source.digest !== createHash('sha256').update(source.excerpt).digest('hex'))
      throw new Error('Stale source');
    add('source', source.id, source);
  }
  add('edition', 'position', edition.position);
  return values;
}

// A choice must select one reviewed side exactly. Null records a reviewed deletion.
export function checkMerge(base, left, right, candidate, resolutions = []) {
  const conflicts = [];
  const snapshots = [];
  const seen = new Map();
  for (const [id, raw] of Object.entries({ base, left, right, candidate })) {
    try {
      const edition = parseEdition(raw);
      const old = seen.get(edition.editionId);
      if (old && (id === 'candidate' || !equal(old, edition)))
        return [{ id, cause: 'Reused edition ID' }];
      seen.set(edition.editionId, edition);
      if (
        !equal(base.scope, edition.scope) ||
        !equal(base.priorPredicates, edition.priorPredicates) ||
        base.position.kind !== edition.position.kind
      ) {
        return [{ id, cause: 'Incompatible review' }];
      }
      snapshots.push(rows(edition));
    } catch {
      return [{ id, cause: 'Invalid edition or source' }];
    }
  }
  if (!Array.isArray(resolutions)) return [{ id: 'review', cause: 'Invalid choices' }];
  const choices = new Map();
  for (const choice of resolutions) {
    if (
      !choice ||
      typeof choice.id !== 'string' ||
      typeof choice.kind !== 'string' ||
      !Object.hasOwn(choice, 'value')
    ) {
      return [{ id: 'review', cause: 'Invalid choice' }];
    }
    const key = choice.kind + ':' + choice.id;
    if (choices.has(key)) return [{ id: choice.id, cause: 'Duplicate choice' }];
    choices.set(key, choice.value);
  }
  const keys = new Set(snapshots.flatMap((snapshot) => [...snapshot.keys()]));
  for (const key of keys) {
    const records = snapshots.map((snapshot) => snapshot.get(key));
    const { id, kind } = records.find(Boolean);
    const [original, a, b, actual] = records.map((record) => record?.value ?? null);
    let expected;
    if (equal(a, b) || equal(original, b)) expected = a;
    else if (equal(original, a)) expected = b;
    else {
      expected = choices.get(key);
      choices.delete(key);
      if (!equal(expected, a) && !equal(expected, b)) {
        conflicts.push({ id, kind, cause: 'Choose a reviewed value' });
        continue;
      }
    }
    if (!equal(expected, actual)) conflicts.push({ id, kind, cause: 'Dropped or unreviewed edit' });
  }
  for (const key of choices.keys()) conflicts.push({ id: key, cause: 'Unexpected choice' });
  return conflicts;
}

if (import.meta.main) {
  const paths = process.argv.slice(2);
  if (paths.length !== 4 && paths.length !== 5)
    throw new Error('Expected base left right candidate [choices]');
  const snapshots = paths.slice(0, 4).map((path) => decodeEdition(readFileSync(path)));
  const choices = paths[4] ? JSON.parse(readFileSync(paths[4], 'utf8')) : [];
  const conflicts = checkMerge(...snapshots, choices);
  console.log(JSON.stringify(conflicts));
  if (conflicts.length) process.exitCode = 1;
}
