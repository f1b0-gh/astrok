import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewWebExamples } from '@astrokjs/testing/examples';
import sample from '../fixtures/receipts/sample.json' with { type: 'json' };
import { evidenceLabel, receiptState } from '../dist/bindings/receipts.js';

test('web example receipt freshness is scoped to the exact reviewed inputs', () => {
  const { review, report } = sample;
  const receipt = reviewWebExamples(review).accept(report);
  assert.equal(receiptState(review, receipt), 'current');
  assert.equal(
    evidenceLabel('public', { kind: 'synthetic', review, receipt }),
    'Synthetic evidence · public · unverified',
  );
  assert.equal(
    evidenceLabel('lab', { kind: 'web', review, receipt }),
    'Web example · lab · current',
  );
  for (const input of [null, {}, report, { ...receipt, cases: [] }])
    assert.equal(receiptState(review, input), 'unverified');
  for (const change of [
    (copy) => {
      copy.documents['lesson.md'] += ' ';
    },
    (copy) => {
      copy.files['preview.mjs'] += ' ';
    },
    (copy) => {
      copy.declarations.bindings.demo.export = 'changed';
    },
    (copy) => {
      copy.declarations.bindings.demo.target = 'private';
    },
    (copy) => {
      copy.cases[0].expect = null;
    },
  ]) {
    const next = structuredClone(review);
    change(next);
    assert.equal(receiptState(next, receipt), 'stale');
    assert.equal(
      evidenceLabel('lab', { kind: 'web', review: next, receipt }),
      'Web example · lab · stale',
    );
  }
});
