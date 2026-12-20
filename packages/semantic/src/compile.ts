import { projectGraph } from '@astrokjs/okf/graph';
import { z } from 'zod';
import { selectGamma } from './gamma.js';
import {
  claimSchema,
  contextSchema,
  linkSchema,
  parseEdition,
  type Edition,
  type EditionContext,
} from './schema.js';
import { resolveSources, type LoadedSite } from './sources.js';

const storyKey = 'x-astrok-story';
const authoredClaim = claimSchema.omit({ sourceId: true }).extend({
  fragment: z.string().min(1),
  support: claimSchema.shape.support.default([]),
  links: z
    .array(linkSchema.omit({ from: true }))
    .max(2000)
    .default([]),
});
const extension = z.strictObject({
  version: z.literal(1),
  claims: z.array(authoredClaim).max(500),
});

export function compileEdition(site: LoadedSite, context: EditionContext): Edition {
  const { gammaEdgeIds = [], ...approved } = contextSchema.parse(context);
  const claims: Edition['claims'] = [];
  const links: Edition['links'] = [];
  const refs = [];
  for (const doc of site.bundle.documents) {
    const annotation = doc.metadata[storyKey];
    if (doc.kind !== 'concept' || annotation === undefined) continue;
    const story = extension.safeParse(annotation);
    if (!story.success) {
      const field = [storyKey, ...(story.error.issues[0]?.path ?? [])].join('.');
      throw new Error(`${doc.path}: invalid ${field}`, { cause: story.error });
    }
    for (const { fragment, links: outgoing, ...claim } of story.data.claims) {
      if (claims.length >= 500 || links.length + outgoing.length > 2000)
        throw new Error('LimitExceeded');
      refs.push({ id: claim.id, documentId: doc.id, fragment });
      claims.push({ ...claim, sourceId: claim.id });
      for (const link of outgoing) links.push({ from: claim.id, ...link });
    }
  }
  return parseEdition({
    format: 'astrok-story/1',
    profile: 'gamma34-eq21/1',
    ...approved,
    claims,
    links,
    anchors: [],
    sources: resolveSources(site, refs),
    gamma: gammaEdgeIds.length ? selectGamma(projectGraph(site.bundle), gammaEdgeIds) : [],
  });
}
