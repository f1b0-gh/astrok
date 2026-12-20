import type { Edition } from './schema.js';
import type { Query, Trace } from './engine.js';

const codes = { near: 0, leads_to: 1, contains: 2, expresses: 3 };
function check(ok: boolean): asserts ok {
  if (!ok) throw new Error('Invalid evidence trace');
}

// Check a returned path against the approved assertions, without running a
// second graph search. Both orientations consume the same underlying edge.
function permittedSteps(edition: Edition, query: Query) {
  const keys = new Map<string, number>();
  const direction = query.direction ?? 'out';
  function add(
    i: number,
    from: string,
    to: string,
    label: string,
    edgeId: string | null,
    sign: number | null,
    proofs: string[],
  ) {
    keys.set(JSON.stringify([from, to, label, edgeId, sign, proofs]), i);
  }
  if (query.layer === 'claims') {
    const byClaim = new Map(edition.claims.map((c) => [c.id, c.sourceId]));
    for (const [i, l] of edition.links.entries()) {
      if (query.predicate !== undefined && query.predicate !== l.predicate) continue;
      const source = byClaim.get(l.from);
      check(source !== undefined);
      if (direction !== 'in') add(i, l.from, l.to, l.predicate, null, null, [source]);
      if (direction !== 'out') add(i, l.to, l.from, l.predicate, null, null, [source]);
    }
  } else {
    for (const [i, g] of edition.gamma.entries()) {
      if (
        (query.relationId !== undefined && query.relationId !== g.relationId) ||
        (query.family !== undefined && query.family !== g.family) ||
        (query.context !== undefined && !g.contexts.includes(query.context))
      )
        continue;
      const sign = codes[g.family];
      const proofs = g.evidence.map((e) => e.id);
      if (direction !== 'in' || sign === 0)
        add(i, g.source, g.target, g.relationId.slice(9), g.edgeId, sign, proofs);
      if (direction !== 'out' || sign === 0)
        add(i, g.target, g.source, g.inverse, g.edgeId, -sign, proofs);
    }
  }
  return keys;
}
export function checkTrace(edition: Edition, query: Query, trace: Trace): void {
  const claims = new Map(edition.claims.map((c) => [c.id, c]));
  const visible =
    query.layer === 'claims'
      ? new Set([...claims.keys(), ...edition.anchors.map((a) => a.id)])
      : new Set([
          ...edition.sources.map((s) => s.documentId),
          ...edition.gamma.flatMap((g) => [g.source, g.target]),
        ]);
  const found = trace.stopReason === 'found';
  check(trace.nodes[0] === query.start && visible.has(query.start));
  check(query.target === undefined || visible.has(query.target));
  check(found === (query.target !== undefined && trace.nodes.includes(query.target)));
  check(trace.truncated === trace.stopReason.endsWith('_limit'));
  check(
    trace.nodes.length <= (query.maxNodes ?? 100) && trace.steps.length <= (query.maxEdges ?? 500),
  );
  if (found)
    check(trace.nodes.at(-1) === query.target && trace.nodes.length === trace.steps.length + 1);
  const allowed = permittedSteps(edition, query);
  const visited = new Map([[query.start, 0]]);
  const seen = new Set<number>();
  for (const [index, step] of trace.steps.entries()) {
    const { from, to, label, edgeId, stType, sourceIds } = step;
    const edge = allowed.get(JSON.stringify([from, to, label, edgeId, stType, sourceIds]));
    check(edge !== undefined && !seen.has(edge));
    seen.add(edge);
    const depth = visited.get(from);
    check(depth !== undefined && depth < (query.maxDepth ?? 3));
    if (found) check(trace.nodes[index] === from && trace.nodes[index + 1] === to);
    if (!visited.has(to)) visited.set(to, depth + 1);
  }
  check(JSON.stringify([...visited.keys()]) === JSON.stringify(trace.nodes));
  const gaps =
    query.layer === 'claims' ? trace.nodes.flatMap((id) => claims.get(id)?.gaps ?? []) : [];
  check(JSON.stringify(gaps) === JSON.stringify(trace.gaps));
}
