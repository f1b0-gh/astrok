import { projectGraph } from '@astrokjs/okf/graph';
import { z } from 'zod';
import { selectGamma } from './gamma.js';
import {
  claimSchema,
  contextSchema,
  gapSchema,
  linkSchema,
  parseEdition,
  type Edition,
  type EditionContext,
} from './schema.js';
import { resolveSources, type LoadedSite } from './sources.js';

const storyKey = 'x-astrok-story';

// Read only this profile's fields. The original OKF mappings retain all other keys.
// parseEdition separately validates the strict exchange produced below.
function optionalValue(value: unknown) {
  return value == null || value === '' || (Array.isArray(value) && !value.length)
    ? undefined
    : value;
}

const authoredGap = z.object({
  ...gapSchema.shape,
  explanations: z.array(z.object(gapSchema.shape.explanations.element.shape)).max(8),
  observations: z.array(z.object(gapSchema.shape.observations.element.shape)).max(8),
});
const outgoingLink = z.object({ ...linkSchema.shape, from: z.never().optional() });
const authoredClaim = z.object({
  ...claimSchema.shape,
  fragment: z.string().min(1),
  sourceId: z.never().optional(),
  support: z.preprocess(optionalValue, claimSchema.shape.support.default([])),
  replaces: z.preprocess(optionalValue, claimSchema.shape.replaces),
  gaps: z.preprocess(optionalValue, z.array(authoredGap).max(8).default([])),
  links: z.preprocess(optionalValue, z.array(outgoingLink).max(2000).default([])),
});
const extension = z.object({
  version: z.literal(1),
  claims: z.array(authoredClaim).max(500),
});

export function compileEdition(site: LoadedSite, context: EditionContext): Edition {
  const { gammaEdgeIds = [], ...approved } = contextSchema.parse(context);
  const claims: Edition['claims'] = [];
  const links: Edition['links'] = [];
  const refs = [];
  for (const doc of site.bundle.documents) {
    const annotation = optionalValue(doc.metadata[storyKey]);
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
      if (claim.replaces === undefined) delete claim.replaces;
      claims.push({ ...claim, sourceId: claim.id });
      for (const { predicate, to } of outgoing) links.push({ from: claim.id, predicate, to });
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
