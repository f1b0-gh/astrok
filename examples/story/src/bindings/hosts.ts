import { gapSchema, positionSchema, scopeSchema, type Edition } from '@astrokjs/semantic';
import type { LoadedSite } from '@astrokjs/semantic/node';
import { z } from 'zod';
import { fromAudit } from './audit.js';
import { fromScene, scenePredicates } from './scene.js';

const reference = z.strictObject({
  id: z.string(),
  documentId: z.string(),
  fragment: z.string(),
});
const cut = {
  synthetic: z.literal(true),
  scope: scopeSchema,
  editionId: z.string(),
  sources: z.array(reference).max(1000),
};
const gaps = z.array(gapSchema).max(8).optional();
const sceneKind = z.enum(['allegation', 'evidence', 'disclosure']);
const publicReport = z.strictObject({
  ...cut,
  format: z.literal('scene.public/1'),
  position: positionSchema.refine((position) => position.kind === 'revision'),
  anchors: z.array(z.strictObject({ id: z.string(), sourceId: z.string() })).max(500),
  scenes: z
    .array(
      z.strictObject({
        id: z.string(),
        kind: sceneKind,
        sourceId: z.string(),
        links: z
          .array(z.strictObject({ predicate: z.enum(scenePredicates), to: z.string() }))
          .max(2000),
        gaps,
      }),
    )
    .max(500),
});
const approvedReview = z.strictObject({
  ...cut,
  format: z.literal('audit.review/1'),
  position: positionSchema.refine((position) => position.kind === 'time'),
  findings: z
    .array(
      z.strictObject({
        id: z.string(),
        subject: z.string(),
        value: z.enum(['unknown', 'pending', 'violated', 'satisfied']),
        sourceId: z.string(),
        support: z.array(z.string()).max(1000),
        gaps,
      }),
    )
    .max(500),
});
const reportSchema = z.discriminatedUnion('format', [publicReport, approvedReview]);
export type PublicReport = z.output<typeof publicReport>;
export type ApprovedReview = z.output<typeof approvedReview>;

// The application has already approved one report and its matching Markdown tree.
export function readReport(value: unknown, site: LoadedSite): Edition {
  const result = reportSchema.safeParse(value);
  if (!result.success) throw new Error('Invalid public report', { cause: result.error });
  const report = result.data;
  return report.format === 'scene.public/1' ? fromScene(report, site) : fromAudit(report, site);
}

const activated = z
  .array(
    z.strictObject({
      id: z.string(),
      kind: sceneKind,
      revision: z.int().nonnegative(),
      cell: z.int().nonnegative(),
      text: z.string().max(8192),
      links: z
        .array(z.strictObject({ relation: z.enum(scenePredicates), target: z.string() }))
        .max(2000),
    }),
  )
  .max(500);

// Only activated public nodes can be matched to the reviewed Markdown. The host
// retains its location data, scene rules and branch decisions.
export function readActivatedScene(nodes: unknown, approved: unknown, site: LoadedSite): Edition {
  const input = activated.safeParse(nodes);
  const review = publicReport.safeParse(approved);
  if (!input.success || !review.success) throw new Error('Invalid activated scene');
  const { position, scenes } = review.data;
  if (position.kind !== 'revision' || input.data.length !== scenes.length)
    throw new Error('Incomplete activated scene');
  const edition = fromScene(review.data, site);
  const bySource = new Map(edition.sources.map((s) => [s.id, s.excerpt]));
  for (const [index, node] of input.data.entries()) {
    const scene = scenes[index];
    if (
      !scene ||
      node.revision > position.revision ||
      node.id !== scene.id ||
      node.kind !== scene.kind
    )
      throw new Error('Unexpected activated scene row');
    if (
      node.links.length !== scene.links.length ||
      !node.links.every(
        ({ relation, target }, i) =>
          relation === scene.links[i]?.predicate && target === scene.links[i]?.to,
      )
    )
      throw new Error('Unexpected activated scene link');
    const text = bySource.get(scene.sourceId)?.split('\n').slice(1).join('\n').trim();
    if (text !== node.text) throw new Error('Unexpected activated scene text');
  }
  return edition;
}
