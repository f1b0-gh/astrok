import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { buildIndex, openQuestions } from '@astrokjs/semantic/sqlite';
import { directQuestions } from '../examples/story/dist/build/cache.js';
import { indexEdition } from '../examples/story/dist/build/incremental.js';
import { digest } from '../examples/story/dist/build/inventory.js';
import { cut } from '../examples/story/tests/editions.mjs';

const edition = await cut('initial');
const claimId = edition.claims[1].id;
const raw = JSON.stringify(edition);
const key = digest(raw);
const expected = directQuestions(edition, claimId);
const start = performance.now();
const index = await buildIndex(edition, key);
const buildMs = performance.now() - start;
assert.deepEqual(await openQuestions(index, key, claimId), expected);

function timing(start, runs) {
  const totalMs = performance.now() - start;
  return { runs, totalMs, meanMs: totalMs / runs };
}
function measure(runs, fn) {
  const start = performance.now();
  for (let i = 0; i < runs; i++) fn();
  return timing(start, runs);
}
const direct = measure(10000, () => directQuestions(edition, claimId));
const indexedStart = performance.now();
for (let i = 0; i < 100; i++) await openQuestions(index, key, claimId);
const reopenAndQuery = timing(indexedStart, 100);

// Both builds validate the whole edition. Only hashes of unaffected
// dependency sets are eligible for reuse in the second measurement.
const previous = indexEdition(edition);
const changed = structuredClone(edition);
changed.editionId = 'corrected';
const source = changed.sources.find((s) => s.id === 'dispatch');
source.excerpt += '\nRevised evidence';
source.digest = digest(source.excerpt);
const clean = indexEdition(changed);
const updated = indexEdition(changed, previous);
assert.equal(clean.checksum, updated.checksum);
const cleanIndex = measure(100, () => indexEdition(changed));
const oneEdit = measure(100, () => indexEdition(changed, previous));
console.log(
  JSON.stringify(
    {
      node: process.version,
      editionId: edition.editionId,
      claimId,
      rows: expected.length,
      editionBytes: Buffer.byteLength(raw),
      indexBytes: index.byteLength,
      buildMs,
      direct,
      reopenAndQuery,
      dependencyIndex: { cleanIndex, oneEdit, recomputed: updated.recomputed },
      peakProcessRSSKiB: process.resourceUsage().maxRSS,
    },
    null,
    2,
  ),
);
