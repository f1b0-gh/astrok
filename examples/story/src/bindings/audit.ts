import { isDeepStrictEqual } from 'node:util';
import { parseEdition, type Edition } from '@astrokjs/semantic';
import { resolveSources, type EditionContext, type LoadedSite } from '@astrokjs/semantic/node';
import type { ApprovedReview } from './hosts.js';

// The lab report supplies each answer and gap. A proposed observation never adds support.
export function fromAudit(
  report: ApprovedReview,
  site: LoadedSite,
  context?: EditionContext,
): Edition {
  const { scope, editionId, position, findings } = report;
  const cut = { scope, editionId, position, priorPredicates: [] };
  if (context && !isDeepStrictEqual(context, cut)) throw new Error('Mismatched audit context');
  return parseEdition({
    ...cut,
    format: 'astrok-story/1',
    profile: 'gamma34-eq21/1',
    sources: resolveSources(site, report.sources),
    anchors: [],
    claims: findings.map(({ id, subject, value, sourceId, support, gaps }, order) => ({
      id,
      subject,
      value,
      order,
      sourceId,
      support,
      gaps: gaps ?? [],
    })),
    links: [],
    gamma: [],
  });
}
