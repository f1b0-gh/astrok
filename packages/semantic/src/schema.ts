import { z } from 'zod';
import { gammaSchema, checkGamma } from './gamma.js';
import { editionBytes, encoded } from './wire.js';

export const id = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/);
export const predicate = z
  .string()
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*:[A-Za-z0-9][A-Za-z0-9._-]*$/);
const prose = z
  .string()
  .min(1)
  .refine((value) => value.trim().length > 0 && value.isWellFormed());
const unique = (values: string[]) => new Set(values).size === values.length;
const refs = z.array(id).max(1000).refine(unique);
const instant = z.iso.datetime({ precision: 0 }).refine((value) => {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value.replace(/Z$/, '.000Z');
});
export const scopeSchema = z.strictObject({ space: id, audience: id, policy: id, caseId: id });
export const positionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('revision'), branch: id, revision: z.int().nonnegative() }),
  z.strictObject({ kind: z.literal('time'), branch: id, effectiveAt: instant, knownAt: instant }),
]);
export const sourceSchema = z.strictObject({
  id,
  documentId: prose.refine((value) => encoded(value) <= 128),
  fragment: prose,
  excerpt: prose.refine((value) => encoded(value) <= 8192),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
});
const explanationSchema = z.strictObject({ id, text: prose, support: refs, challenge: refs });
const observationSchema = z.strictObject({
  id,
  label: prose,
  ifObserved: prose,
  wouldSupport: refs,
  wouldChallenge: refs,
});
export const gapSchema = z.strictObject({
  id,
  question: prose,
  state: z.enum(['open', 'resolved']),
  explanations: z.array(explanationSchema).max(8),
  observations: z.array(observationSchema).max(8),
});
export const anchorSchema = z.strictObject({ id, sourceId: id });
export const claimSchema = z.strictObject({
  id,
  subject: prose,
  value: prose,
  order: z.int().nonnegative(),
  sourceId: id,
  support: refs,
  gaps: z.array(gapSchema).max(8).default([]),
  replaces: id.optional(),
});
export const linkSchema = z.strictObject({ from: id, predicate, to: id });
export const contextSchema = z.strictObject({
  scope: scopeSchema,
  editionId: id,
  position: positionSchema,
  priorPredicates: z.array(predicate).refine(unique),
  gammaEdgeIds: z.array(z.string()).max(2000).optional(),
});
const shape = contextSchema.omit({ gammaEdgeIds: true }).extend({
  format: z.literal('astrok-story/1'),
  profile: z.literal('gamma34-eq21/1'),
  sources: z.array(sourceSchema).max(1000),
  anchors: z.array(anchorSchema).max(500),
  claims: z.array(claimSchema).max(500),
  links: z.array(linkSchema).max(2000),
  gamma: z.array(gammaSchema).max(2000),
});
export type Edition = z.output<typeof shape>;
export type Scope = z.output<typeof scopeSchema>;
export type Position = z.output<typeof positionSchema>;
export type Source = z.output<typeof sourceSchema>;
export type Claim = z.output<typeof claimSchema>;
export type Anchor = z.output<typeof anchorSchema>;
export type Link = z.output<typeof linkSchema>;
export type Gap = z.output<typeof gapSchema>;
export type Observation = z.output<typeof observationSchema>;
export type Explanation = z.output<typeof explanationSchema>;
export type EditionContext = z.input<typeof contextSchema>;

function requireValid(value: unknown, code: string): asserts value {
  if (!value) throw new Error(code);
}
function ids(items: readonly { id: string }[]) {
  const result = new Set(items.map((item) => item.id));
  requireValid(result.size === items.length, 'Duplicate ID');
  return result;
}

function checkReferences(edition: Edition) {
  const { claims, anchors, sources, links, gamma } = edition;
  requireValid(
    claims.length + anchors.length <= 500 && links.length + gamma.length <= 2000,
    'LimitExceeded',
  );
  const visible = ids(sources);
  const targets = ids([...claims, ...anchors]);
  const order = new Map(claims.map((c) => [c.id, c.order]));
  requireValid(new Set(order.values()).size === claims.length, 'Duplicate order');
  const gaps = claims.flatMap((c) => c.gaps);
  ids(gaps);
  for (const anchor of anchors) requireValid(visible.has(anchor.sourceId), 'Unknown source');
  for (const claim of claims) {
    requireValid(
      visible.has(claim.sourceId) && claim.support.every((s) => visible.has(s)),
      'Unknown source',
    );
    if (claim.replaces !== undefined)
      requireValid((order.get(claim.replaces) ?? Infinity) < claim.order, 'Invalid replacement');
  }
  for (const gap of gaps) {
    const alternatives = ids(gap.explanations);
    ids(gap.observations);
    for (const e of gap.explanations)
      requireValid(
        [...e.support, ...e.challenge].every((s) => visible.has(s)),
        'Unknown citation',
      );
    for (const o of gap.observations) {
      requireValid(
        [...o.wouldSupport, ...o.wouldChallenge].every((x) => alternatives.has(x)) &&
          !o.wouldSupport.some((x) => o.wouldChallenge.includes(x)),
        'Invalid observation',
      );
    }
  }
  requireValid(
    unique(links.map((l) => JSON.stringify([l.from, l.predicate, l.to]))),
    'Duplicate link',
  );
  checkGamma(gamma);
  const prior = new Set(edition.priorPredicates);
  for (const link of links) {
    const from = order.get(link.from);
    requireValid(from !== undefined && targets.has(link.to), 'UnavailableTarget');
    if (prior.has(link.predicate))
      requireValid((order.get(link.to) ?? -1) < from, 'UnavailableTarget');
  }
  requireValid(unique(gamma.map((edge) => edge.edgeId)), 'Duplicate edge');
}
export function parseEdition(value: unknown): Edition {
  const parsed = shape.safeParse(value);
  if (!parsed.success) throw new Error('Invalid edition', { cause: parsed.error });
  const edition = parsed.data;
  requireValid(encoded(JSON.stringify(edition)) <= editionBytes, 'LimitExceeded');
  checkReferences(edition);
  edition.claims.sort((a, b) => a.order - b.order);
  return edition;
}
