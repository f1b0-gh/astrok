import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { decodeEdition } from '@astrokjs/semantic';
import { z } from 'zod';
import { digest } from '../dist/build/inventory.js';

const root = join(import.meta.dirname, '../fixtures/hosts');
const json = async (path) => JSON.parse(await readFile(join(root, path), 'utf8'));
const revision = z.string().regex(/^[0-9a-f]{40,64}$/);
const provenance = z.strictObject({
  producedBy: z.literal('host'),
  synthetic: z.literal(false),
  sourceRevision: revision,
  adapterRevision: revision,
  outputs: z.record(
    z.string(),
    z.strictObject({ editionId: z.string().min(1), digest: z.hash('sha256') }),
  ),
});
const hosts = {
  scene: provenance.extend({ scenario: z.literal('ferry') }),
  audit: provenance.extend({
    scenario: z.literal('withdrawal'),
    audienceReview: revision,
    releaseReview: revision,
    coverageGapId: z.string().min(1),
  }),
};

test('a reader-authored withdrawal cannot qualify as an evaluated export', async () => {
  const report = await json('../withdrawal/confirmed/public.json');
  assert.equal(report.synthetic, true);
  assert.equal(hosts.audit.safeParse(report).success, false);
  const review = {
    scenario: 'withdrawal',
    sourceRevision: 'a'.repeat(40),
    adapterRevision: 'b'.repeat(40),
    audienceReview: 'c'.repeat(40),
    releaseReview: 'd'.repeat(40),
    coverageGapId: 'coverage',
    outputs: {},
  };
  assert.equal(
    hosts.audit.safeParse({ ...review, producedBy: 'reader', synthetic: false }).success,
    false,
  );
  assert.equal(
    hosts.audit.safeParse({ ...review, producedBy: 'host', synthetic: report.synthetic }).success,
    false,
  );
  assert.equal(
    hosts.audit.safeParse({
      ...review,
      producedBy: 'host',
      synthetic: false,
      sourceRevision: undefined,
    }).success,
    false,
  );
});

async function loadOutputs(host, review, labels) {
  assert.deepEqual(Object.keys(review.outputs).sort(), [...labels].sort());
  const editions = {};
  for (const label of labels) {
    const pin = review.outputs[label];
    const raw = await readFile(join(root, host, label + '.json'));
    assert.equal(digest(raw), pin.digest);
    const edition = decodeEdition(raw);
    assert.equal(edition.editionId, pin.editionId);
    for (const source of edition.sources) assert.equal(source.digest, digest(source.excerpt));
    editions[label] = edition;
  }
  return editions;
}

test('two_external_hosts_match_frozen_expectations', async (t) => {
  const manifest = await json('manifest.json');
  assert.equal(manifest.format, 'astrok-host-review/1');
  const expected = await json('../expected.json');
  const pending = [];
  for (const [host, schema] of Object.entries(hosts)) {
    if (manifest[host].producedBy === null) {
      assert.equal(manifest[host].sourceRevision, null);
      assert.equal(manifest[host].adapterRevision, null);
      assert.ok(Object.values(manifest[host].outputs).every((output) => output.digest === null));
      pending.push(host);
      continue;
    }
    const review = schema.parse(manifest[host]);
    if (host === 'scene') {
      const cuts = await loadOutputs(host, review, ['r1', 'r3', 'r6', 'alternate', 'rewind']);
      for (const [name, row] of Object.entries(expected.ferry)) {
        const edition = cuts[name];
        assert.equal(edition.position.revision, Number(name.slice(1)));
        assert.deepEqual(
          edition.claims.map((c) => c.id),
          row.claims,
        );
        assert.deepEqual(
          edition.links.map((l) => [l.from, l.predicate, l.to]),
          expected.links.slice(0, row.links),
        );
      }
      assert.notEqual(cuts.alternate.position.branch, cuts.r3.position.branch);
      assert.ok(!cuts.alternate.claims.some((c) => c.id === 'manifest'));
      assert.deepEqual(cuts.rewind, cuts.r1);
    } else {
      const cuts = await loadOutputs(host, review, Object.keys(expected.withdrawal));
      for (const [name, row] of Object.entries(expected.withdrawal)) {
        const edition = cuts[name];
        assert.equal(edition.position.effectiveAt, row.effectiveAt);
        assert.equal(edition.position.knownAt, row.knownAt);
        assert.deepEqual(
          edition.claims.map((c) => c.id),
          expected.questions,
        );
        assert.deepEqual(
          edition.claims.map((c) => c.value),
          row.values,
        );
      }
      const write = cuts.confirmed.claims[1];
      const resolved = write.gaps.find((gap) => gap.id === 'write-result');
      assert.equal(resolved.state, 'resolved');
      const support = resolved.explanations.find((e) => e.id === 'committed').support;
      for (const id of ['receipt', 'readback']) {
        assert.ok(write.support.includes(id) && support.includes(id));
        const source = cuts.confirmed.sources.find((source) => source.id === id);
        assert.match(source.excerpt, /op17/);
        assert.match(source.excerpt, /v42/);
        assert.doesNotMatch(source.excerpt, /synthetic/i);
      }
      assert.notEqual(review.coverageGapId, 'write-result');
      assert.ok(
        cuts.confirmed.claims.some((c) =>
          c.gaps.some((g) => g.id === review.coverageGapId && g.state === 'open'),
        ),
      );
    }
  }
  if (pending.length) t.skip('Pending independent reviewed exports from ' + pending.join(', '));
});
