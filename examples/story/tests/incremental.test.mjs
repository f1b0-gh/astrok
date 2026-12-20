import assert from 'node:assert/strict';
import test from 'node:test';
import { affected, indexEdition, rebuild } from '../dist/build/incremental.js';
import { digest, inventory } from '../dist/build/inventory.js';
import { prepare } from '../dist/build/stage.js';
import { cut } from './editions.mjs';

test('incremental_matches_clean across authorized cuts, comparisons and rewinds', async () => {
  let previous = [];
  for (const cuts of [
    ['r1'],
    ['r1', 'r3'],
    ['r3', 'r6'],
    ['r1'],
    ['initial', 'confirmed'],
    ['confirmed', 'deadline'],
    ['initial'],
  ]) {
    const selection = { caseId: cuts[0].startsWith('r') ? 'ferry' : 'withdrawal', cuts };
    const staged = await rebuild(selection, previous);
    try {
      const fresh = await prepare(selection);
      try {
        assert.deepEqual(await inventory(staged.directory), await inventory(fresh.directory));
        assert.deepEqual(staged.outputs, fresh.outputs);
        assert.deepEqual(staged.delta, fresh.delta);
        for (const [i, view] of fresh.views.entries()) {
          assert.deepEqual(staged.views[i].edition, view.edition);
          assert.deepEqual(staged.views[i].sources, view.sources);
          assert.equal(staged.views[i].evidenceLabel, view.evidenceLabel);
          assert.deepEqual(staged.indexes[i].rows, indexEdition(view.edition).rows);
        }
        previous = staged.indexes;
      } finally {
        await fresh.dispose();
      }
    } finally {
      await staged.dispose();
    }
  }
  await assert.rejects(rebuild({ caseId: 'ferry', cuts: ['r6', 'r1'] }, previous), /approval/);
});

test('missing dependencies force a clean rebuild and cycles terminate', async () => {
  const input = await cut('initial');
  input.links = [
    { from: 'publication_due', predicate: 'sample:cites', to: 'no_committed_write' },
    { from: 'no_committed_write', predicate: 'sample:cites', to: 'publication_due' },
  ];
  const old = indexEdition(input);
  assert.deepEqual(
    [...affected(old, ['source:dispatch'])],
    ['no_committed_write', 'publication_due'],
  );
  old.consumers.delete('source:dispatch');
  input.sources.find((s) => s.id === 'dispatch').fragment = 'updated';
  const repaired = indexEdition(input, old);
  assert.equal(repaired.recomputed.length, input.claims.length);
  assert.deepEqual(repaired.rows, indexEdition(input).rows);
});

test('100 seeded histories preserve dependency fingerprints across moves and replacements', async () => {
  const base = await cut('initial');
  for (let seed = 1; seed <= 100; seed++) {
    try {
      let previous = indexEdition(base);
      let state = seed;
      for (let step = 0; step < 5; step++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        const input = structuredClone(base);
        input.editionId = 'revision-' + seed + '-' + step;
        const source = input.sources.find((s) => s.id === 'dispatch');
        const receipts = new Map();
        switch (state % 10) {
          case 0:
            source.fragment = 'renamed-' + seed;
            break;
          case 1:
            source.documentId = 'moved/doc-' + seed;
            break;
          case 2:
            source.excerpt += '\nRevised evidence ' + seed;
            source.digest = digest(source.excerpt);
            break;
          case 3:
            input.claims[1].support = ['permission'];
            input.sources = input.sources.filter((s) => s !== source);
            break;
          case 4:
            input.claims.pop();
            break;
          case 5:
            input.links.push({
              from: input.claims[0].id,
              predicate: 'sample:refers',
              to: input.claims[2].id,
            });
            break;
          case 6:
            receipts.set('publication_due', digest('receipt' + seed));
            break;
          case 7:
            input.position.branch = 'other';
            break;
          case 8:
            input.scope.policy = 'narrower';
            break;
          case 9:
            input.claims[1].gaps[0].explanations[1].support = ['dispatch'];
            break;
        }
        const next = indexEdition(input, previous, receipts);
        const clean = indexEdition(input, undefined, receipts);
        assert.deepEqual(next.rows, clean.rows);
        assert.equal(next.checksum, clean.checksum);
        assert.equal(next.rows.size, input.claims.length);
        assert.ok(!JSON.stringify([...next.rows]).includes(source.excerpt));
        previous = next;
      }
      // Restoring the original cut must drop deleted evidence and receipt state.
      assert.deepEqual(indexEdition(base, previous).rows, indexEdition(base).rows);
    } catch (cause) {
      throw new Error('Failed seed ' + seed, { cause });
    }
  }
});
