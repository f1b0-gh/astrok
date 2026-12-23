import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ATKA_NATIVE_PROFILE, reviewWebExamples } from '@astrokjs/testing/examples';

const lock = {
  format: 1,
  spec_digest: '2c8ce3998005408c595bd4943b780201556286cb7f2689b6b7e3ae4fd94fed3f',
  bindings_digest: 'b693b0957c0c3818ac853f36b7aa6042f1836850d13a8e906db2886d6e8483d6',
  coverage: { 'two:web': '0a79b1c09cd0c709fa994bafad891d2fe8927bf5847dae02e835157dab7b9ee6' },
};
const bundle = {
  lock,
  documents: { 'index.md': 'index', 'lesson.md': 'lesson' },
  declarations: {
    format: 1,
    bindings: { demo: { target: 'web', module: 'preview.mjs', export: 'observe', files: [] } },
  },
  files: { 'preview.mjs': 'driver' },
  cases: [
    { id: 'two', binding: 'demo', line: 7, source: 'lesson.md', input: { x: 1 }, expect: { n: 2 } },
  ],
};
const row = {
  id: 'two',
  target: 'web',
  binding: 'demo',
  source: 'lesson.md',
  line: 7,
  status: 'passed',
  expected: { n: 2 },
  observed: { n: 2 },
  spec_digest: lock.spec_digest,
  binding_digest: 'f6cbc0e3aa00727c44f9e3defbf4c5a6a999094db0958af78209d81e3f73f4b9',
  artifact_digest: 'e36aa70cc47e2055c8f62fbe48e85c90941a5e8f8990aea3321e926bab433892',
  files_sha256: {
    'preview.mjs': 'b4def8217cadae26d4da633fd2a4e58e326cbb5d570afdc3989484da07af3579',
  },
  evidence: 'private-trace',
};
const report = {
  format: 1,
  status: 'passed',
  target: 'web',
  verifier_profile: ATKA_NATIVE_PROFILE,
  spec_digest: lock.spec_digest,
  run: 'private-path',
  results: [row],
};

test('a current native web report produces only the public identifiers and input fingerprints', () => {
  const review = reviewWebExamples(bundle);
  assert.equal(review.current(undefined), false);
  const receipt = review.accept(report);
  assert.equal(review.current(receipt), true);
  assert.deepEqual(
    receipt.cases.map((c) => c.id),
    ['two'],
  );
  assert.doesNotMatch(JSON.stringify(receipt), /private|observed|expected|\.mjs/);
  const changed = reviewWebExamples({ ...bundle, files: { 'preview.mjs': 'updated' } });
  assert.equal(changed.current(receipt), false);
  assert.throws(() => changed.accept(report));
  const declarations = structuredClone(bundle.declarations);
  declarations.bindings.demo.export = 'other';
  const updated = reviewWebExamples({
    ...bundle,
    declarations,
    lock: {
      ...lock,
      bindings_digest: '14dbeea8be13285d7c29cfe315feb229375a775f80103ce13d9cbf4e0198fcfa',
    },
  });
  assert.equal(updated.current(receipt), false);
  assert.throws(() => updated.accept(report));
  receipt.cases.length = 0;
  assert.equal(review.current(receipt), false);
});

test('only the Atka native profile can issue or reuse a web receipt', () => {
  assert.equal(ATKA_NATIVE_PROFILE, 'atka-native/1');
  const review = reviewWebExamples(bundle);
  const receipt = review.accept({ ...report, verifier_profile: 'atka-native/1' });
  assert.equal(receipt.profile, 'atka-native/1');
  for (const profile of ['lo-spec-native/1', 'atka-native/2', undefined]) {
    assert.throws(() => review.accept({ ...report, verifier_profile: profile }));
    assert.equal(review.current({ ...receipt, profile }), false);
  }
});

test('missing cases, drift, failed execution and mismatched observations cannot pass', () => {
  for (const change of [
    { cases: [] },
    { cases: [...bundle.cases, ...bundle.cases] },
    { documents: { ...bundle.documents, 'lesson.md': 'edited' } },
    { cases: [{ ...bundle.cases[0], line: 9 }] },
    { files: {} },
    { declarations: { format: 1, bindings: {} } },
  ])
    assert.throws(() => reviewWebExamples({ ...bundle, ...change }));
  const review = reviewWebExamples(bundle);
  for (const change of [
    { target: 'all' },
    { verifier_profile: 'other' },
    { status: 'failed' },
    { results: [] },
    { results: [row, row] },
    { spec_digest: 'old' },
    ...[
      { status: 'unknown' },
      { status: 'error' },
      { observed: undefined },
      { observed: { n: true } },
      { binding: 'other' },
      { line: 8 },
      { expected: { n: 1 } },
      { files_sha256: {} },
      { id: 'other' },
    ].map((fields) => ({ results: [{ ...row, ...fields }] })),
  ])
    assert.throws(() => review.accept({ ...report, ...change }));
});
