import assert from 'node:assert/strict';
import test from 'node:test';
import { WasmDatabase } from '@astrokjs/okf/sqlite';
import { parseEdition } from '@astrokjs/semantic';
import { buildIndex, openQuestions } from '@astrokjs/semantic/sqlite';
import { digest } from '../dist/build/inventory.js';
import { directQuestions, QuestionCache } from '../dist/build/cache.js';
import { cut } from './editions.mjs';

const claim = 'no_committed_write';
const hash = (edition) => digest(JSON.stringify(edition));

test('one approved edition per index, from any domain', async () => {
  const early = await cut('initial');
  const late = await cut('confirmed');
  const other = parseEdition({
    ...early,
    editionId: 'garden',
    scope: { ...early.scope, caseId: 'trees' },
    claims: early.claims.map((c, i) => ({ ...c, id: 'plot' + i, value: 'fruit' })),
  });
  for (const input of [early, late, other]) {
    const key = input.claims[1].id;
    const expected = directQuestions(input, key);
    assert.equal(expected.length, input === late ? 0 : 4);
    const id = hash(input);
    const bytes = await buildIndex(input, id);
    assert.deepEqual(await openQuestions(bytes, id, key), expected);
    assert.equal(await openQuestions(bytes, id, 'not-visible').then((rows) => rows.length), 0);
    assert.deepEqual(bytes, await buildIndex(input, id));
    const db = await WasmDatabase.open(bytes);
    try {
      assert.equal(db.prepare('PRAGMA user_version').get().user_version, 1);
      assert.equal(
        db.prepare('SELECT count(*) AS n FROM citation WHERE role = ?').get('support').n,
        input === late ? 2 : 0,
      );
      assert.ok(bytes.byteLength <= 4 * 1024 * 1024);
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
    } finally {
      db.close();
    }
  }
});

test('stale, swapped, oversize and damaged snapshots fall back to the admitted edition', async () => {
  const early = await cut('initial');
  const late = await cut('confirmed');
  const key = hash(early);
  const bytes = await buildIndex(early, key);
  const swapped = await buildIndex(late, hash(late));
  await assert.rejects(buildIndex(late, key));
  await assert.rejects(openQuestions(swapped, key, claim));
  await assert.rejects(openQuestions(bytes, hash(late), claim));
  await assert.rejects(openQuestions(new Uint8Array(4 * 1024 * 1024 + 1), key, claim));
  const damaged = bytes.slice();
  damaged.fill(0, 0, 100);
  await assert.rejects(openQuestions(damaged, key, claim));
  for (const failure of [
    async () => swapped,
    async () => damaged,
    async () => {
      throw new Error('SQLITE_FULL');
    },
  ]) {
    const cache = new QuestionCache(async () => ({ buildIndex: failure, openQuestions }));
    assert.deepEqual(await cache.questions(early, claim), directQuestions(early, claim));
    assert.equal(cache.usage.slots, 0);
  }
  const cache = new QuestionCache(async () => ({ buildIndex: async () => bytes, openQuestions }));
  assert.deepEqual(await cache.questions(early, claim), directQuestions(early, claim));
  bytes[bytes.length - 1] ^= 1;
  assert.deepEqual(await cache.questions(early, claim), directQuestions(early, claim));
  assert.equal(cache.usage.slots, 0);
});

test('one writer reserves before building and 100 revisions use at most eight slots', async () => {
  const input = await cut('initial');
  const cache = new QuestionCache();
  const expected = directQuestions(input, claim);
  const revision = (i) => ({ ...input, editionId: 'edition' + i });
  for (let i = 0; i < 100; i++) {
    const pending = cache.questions(revision(i), claim);
    assert.equal(cache.usage.busy, 1);
    assert.ok(cache.usage.reservedBytes <= 32 * 1024 * 1024);
    assert.deepEqual(await pending, expected);
    assert.equal(cache.usage.slots, Math.min(i + 1, 8));
  }
  const reads = Array.from({ length: 8 }, (_, i) => cache.questions(revision(i + 92), claim));
  assert.deepEqual(cache.usage, { slots: 8, busy: 8, reservedBytes: 32 * 1024 * 1024 });
  const fallback = cache.questions(revision(101), claim);
  assert.equal(cache.usage.busy, 8);
  for (const rows of await Promise.all([...reads, fallback])) assert.deepEqual(rows, expected);
  assert.equal(cache.usage.busy, 0);
  assert.deepEqual(await cache.questions(revision(0), claim), expected);
  assert.deepEqual(await cache.questions(await cut('confirmed'), claim), []);
});

test('10,000 direct lookups have no durable output', async () => {
  const { mkdtempDisposable, readdir } = await import('node:fs/promises');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const early = await cut('initial');
  await using scratch = await mkdtempDisposable(join(tmpdir(), 'story-queries-'));
  const cwd = process.cwd();
  try {
    process.chdir(scratch.path);
    for (let i = 0; i < 10000; i++) assert.equal(directQuestions(early, claim).length, 4);
    assert.deepEqual(await readdir(scratch.path), []);
  } finally {
    process.chdir(cwd);
  }
});

test('a valid edition can overflow the index and still answer directly', async () => {
  const input = await cut('initial');
  // SQLite repeats both long foreign keys in every citation. The exchange
  // stores each key once and remains below the 1 MiB edition limit.
  const support = Array.from({ length: 900 }, (_, i) => 'item' + i);
  for (const id of support) input.sources.push({ ...input.sources[0], id });
  input.claims[1].gaps = Array.from({ length: 3 }, (_, i) => ({
    id: 'G'.repeat(127) + i,
    question: 'Question',
    state: 'open',
    observations: [],
    explanations: Array.from({ length: 8 }, (_, j) => ({
      id: 'Y'.repeat(127) + j,
      text: 'Test',
      support,
      challenge: [],
    })),
  }));
  const data = parseEdition(input);
  assert.ok(Buffer.byteLength(JSON.stringify(data)) < 1024 * 1024);
  await assert.rejects(buildIndex(data, hash(data)), { resultCode: 13 });
  assert.deepEqual(directQuestions(data, claim), []);
  const early = await cut('initial');
  const key = hash(early);
  assert.deepEqual(
    await openQuestions(await buildIndex(early, key), key, claim),
    directQuestions(early, claim),
  );
});
