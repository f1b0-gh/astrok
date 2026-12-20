import { z } from 'zod';
import type { Graph, GraphKind } from '@astrokjs/okf/graph';
import { encoded } from './wire.js';

const kind = z.enum(['event', 'thing', 'concept']);
export const familySchema = z.enum(['near', 'leads_to', 'contains', 'expresses']);
type Family = z.infer<typeof familySchema>;
export function allowed(source: GraphKind, family: Family, target: GraphKind): boolean {
  switch (family) {
    case 'near':
      return source === target;
    case 'leads_to':
      return source === 'event' && target === 'event';
    case 'contains':
      return (
        (source === 'event' && target !== 'concept') || (source === 'thing' && target === 'thing')
      );
    case 'expresses':
      return target === 'concept' || (source === 'event' && target === 'event');
  }
}
const text = z.string().refine((value) => value.trim().length > 0 && value.isWellFormed());
const key = text.refine((value) => encoded(value) <= 128);
const offset = z.int().positive().nullable();
const evidence = z.strictObject({
  id: key,
  edgeId: key,
  sourcePath: text,
  sourceFragment: z.string().nullable(),
  targetFragment: z.string().nullable(),
  sourceLine: offset,
  sourceColumn: offset,
  kind: z.literal('graph_relation'),
  detail: z.string().nullable(),
});
export const gammaSchema = z
  .strictObject({
    edgeId: key,
    source: key,
    target: key,
    sourceKind: kind,
    targetKind: kind,
    family: familySchema,
    relationId: key.refine(
      (value) => value.startsWith('semantic:') && value.slice(9).trim().length > 0,
    ),
    inverse: text,
    contexts: z.array(text),
    origin: z.enum(['explicit', 'inferred']),
    weight: z.number().nonnegative(),
    confidence: z.number().min(0).max(1).nullable(),
    evidence: z.array(evidence).min(1),
  })
  .refine(
    (g) =>
      allowed(g.sourceKind, g.family, g.targetKind) &&
      (g.family !== 'near' || g.inverse === g.relationId.slice(9)) &&
      new Set(g.contexts).size === g.contexts.length &&
      g.evidence.every((e) => e.edgeId === g.edgeId) &&
      (g.origin !== 'inferred' ||
        (g.confidence !== null && g.evidence.every((e) => e.detail?.trim()))),
  );
export type Gamma = z.output<typeof gammaSchema>;
export function checkGamma(edges: Gamma[]) {
  const kinds = new Map<string, GraphKind>();
  const definitions = new Map<string, Gamma>();
  const citations = new Set<string>();
  for (const edge of edges) {
    const previous = definitions.get(edge.relationId);
    if (previous && (previous.family !== edge.family || previous.inverse !== edge.inverse))
      throw new Error('Invalid relation definition');
    definitions.set(edge.relationId, edge);
    for (const [doc, k] of [
      [edge.source, edge.sourceKind],
      [edge.target, edge.targetKind],
    ] as const) {
      if (kinds.has(doc) && kinds.get(doc) !== k) throw new Error('Inconsistent kind');
      kinds.set(doc, k);
    }
    for (const proof of edge.evidence) {
      if (citations.has(proof.id)) throw new Error('Duplicate evidence');
      citations.add(proof.id);
    }
  }
}
export function selectGamma(graph: Graph, edgeIds: readonly string[]): Gamma[] {
  const selected = new Set(edgeIds);
  if (selected.size !== edgeIds.length) throw new Error('Duplicate selection');
  const nodes = new Map(graph.nodes.map((n) => [n.id, n.graphKind]));
  const relations = new Map(graph.relations.map((r) => [r.id, r]));
  const proofs = Map.groupBy(graph.evidence, (e) => e.edgeId);
  const edges = graph.edges
    .filter((e) => selected.has(e.id))
    .map(({ id, relation, ...edge }) => {
      const definition = relations.get(relation);
      const parsed = gammaSchema.safeParse({
        ...edge,
        edgeId: id,
        sourceKind: nodes.get(edge.source),
        targetKind: nodes.get(edge.target),
        relationId: relation,
        inverse: definition?.inverse,
        family: definition?.family,
        evidence: proofs.get(id),
      });
      if (!parsed.success) throw new Error('Invalid Gamma selection', { cause: parsed.error });
      return parsed.data;
    });
  if (edges.length !== selected.size) throw new Error('Unknown Gamma edge');
  checkGamma(edges);
  return edges;
}
