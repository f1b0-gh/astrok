import { ATKA_NATIVE_PROFILE, reviewWebExamples, type WebReview } from '@astrokjs/testing/examples';
import { z } from 'zod';

const digest = z.hash('sha256');
const webReceipt = z.strictObject({
  profile: z.literal(ATKA_NATIVE_PROFILE),
  spec: digest,
  bindings: digest,
  cases: z
    .array(
      z.strictObject({
        id: z.string(),
        line: z.int().positive(),
        binding: z.string(),
        artifact: digest,
        digest,
      }),
    )
    .min(1)
    .max(256),
});

export function receiptState(
  review: WebReview,
  receipt: unknown,
): 'current' | 'stale' | 'unverified' {
  if (!webReceipt.safeParse(receipt).success) return 'unverified';
  try {
    return reviewWebExamples(review).current(receipt) ? 'current' : 'stale';
  } catch {
    // A previous receipt can outlive its reviewed baseline.
    return 'stale';
  }
}

// A verifier for a web example has no authority over a synthetic host finding.
export function evidenceLabel(
  audience: string,
  evidence: { kind: 'synthetic' } | { kind: 'web'; review: WebReview; receipt: unknown },
): string {
  if (evidence.kind === 'synthetic') return `Synthetic evidence · ${audience} · unverified`;
  return `Web example · ${audience} · ${receiptState(evidence.review, evidence.receipt)}`;
}
