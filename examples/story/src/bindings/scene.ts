import { isDeepStrictEqual } from 'node:util';
import { parseEdition, type Edition } from '@astrokjs/semantic';
import { resolveSources, type EditionContext, type LoadedSite } from '@astrokjs/semantic/node';
import type { PublicReport } from './hosts.js';

export const scenePredicates = [
  'same_case_as',
  'revealed_by',
  'corroborates',
  'challenges',
  'qualifies',
  'cites',
] as const;

// The host has selected the branch, activated the scenes and resolved the public decisions.
// Array order breaks ties between disclosures made at the same revision.
export function fromScene(
  report: PublicReport,
  site: LoadedSite,
  context?: EditionContext,
): Edition {
  const { scope, editionId, position, scenes, anchors } = report;
  const cut = {
    scope,
    editionId,
    position,
    priorPredicates: ['scene:cites', 'scene:corroborates', 'scene:challenges', 'scene:qualifies'],
  };
  if (context && !isDeepStrictEqual(context, cut)) throw new Error('Mismatched scene context');
  const publicAnchors = new Set(anchors.map((anchor) => anchor.id));
  const links = scenes.flatMap((scene) =>
    scene.links.map(({ predicate, to }) => {
      const targetsAnchor = predicate === 'same_case_as' || predicate === 'revealed_by';
      if (!scenePredicates.includes(predicate) || publicAnchors.has(to) !== targetsAnchor) {
        throw new Error('Invalid scene link');
      }
      return { from: scene.id, predicate: 'scene:' + predicate, to };
    }),
  );
  return parseEdition({
    ...cut,
    format: 'astrok-story/1',
    profile: 'gamma34-eq21/1',
    sources: resolveSources(site, report.sources),
    anchors,
    claims: scenes.map(({ id, kind, sourceId, gaps }, order) => ({
      id,
      subject: scope.caseId,
      value: kind,
      order,
      sourceId,
      support: [],
      gaps: gaps ?? [],
    })),
    links,
    gamma: [],
  });
}
