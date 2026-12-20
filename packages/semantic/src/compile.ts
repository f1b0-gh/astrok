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

const extension = z.strictObject({
  version: z.literal(1),
  claims: z
    .array(
      claimSchema
        .omit({ sourceId: true })
        .extend({ fragment: z.string().min(1), support: claimSchema.shape.support.default([]) }),
    )
    .max(500),
  links: z.array(linkSchema).max(2000).default([]),
});
export function compileEdition(site: LoadedSite, context: EditionContext): Edition {
  const { gammaEdgeIds = [], ...approved } = contextSchema.parse(context);
  const claims: Edition['claims'] = [];
  const links: Edition['links'] = [];
  const refs = [];
  for (const doc of site.bundle.documents) {
    if (doc.metadata.astrok_story === undefined) continue;
    const story = extension.parse(doc.metadata.astrok_story);
    for (const { fragment, ...claim } of story.claims) {
      refs.push({ id: claim.id, documentId: doc.id, fragment });
      claims.push({ ...claim, sourceId: claim.id });
    }
    links.push(...story.links);
    if (claims.length > 500 || links.length > 2000) throw new Error('LimitExceeded');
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
