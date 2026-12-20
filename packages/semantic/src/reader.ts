import { checkTrace } from './trace.js';
import { parseEdition, type Edition } from './schema.js';
import {
  responseSchema,
  querySchema,
  traceSchema,
  deltaSchema,
  type Request,
  type Engine,
  type Query,
  type Report,
  type Delta,
  type Trace,
} from './engine.js';
export interface Reader {
  inspect(edition: Edition): Promise<Report>;
  compare(before: Edition, after: Edition): Promise<Delta>;
  walk(edition: Edition, query: Query): Promise<Trace>;
}
function requireMatch(ok: boolean): void {
  if (!ok) throw new Error('Invalid reader response');
}
export function createReader(engine: Engine): Reader {
  async function execute(request: Request) {
    const response = responseSchema.parse(await engine.run(structuredClone(request)));
    if ('error' in response) throw new Error(response.error);
    requireMatch(response.op === request.op);
    return response.result;
  }
  return {
    async inspect(input) {
      const edition = parseEdition(input);
      const report = parseEdition(await execute({ op: 'inspect', edition }));
      requireMatch(JSON.stringify(edition) === JSON.stringify(report));
      return report;
    },
    async compare(a, b) {
      const before = parseEdition(a);
      const after = parseEdition(b);
      if (JSON.stringify(before.scope) !== JSON.stringify(after.scope))
        throw new Error('ScopeMismatch');
      const delta = deltaSchema.parse(await execute({ op: 'compare', before, after }));
      const old = new Map(before.claims.map((c) => [c.id, c.sourceId]));
      const next = new Map(after.claims.map((c) => [c.id, c.sourceId]));
      requireMatch(
        delta.added.every((id) => !old.has(id) && next.has(id)) &&
          delta.removed.every((id) => old.has(id) && !next.has(id)),
      );
      requireMatch(
        delta.changed.every((c) => old.get(c.id) === c.before && next.get(c.id) === c.after),
      );
      const edges = new Set([...before.gamma, ...after.gamma].map((g) => g.edgeId));
      requireMatch(delta.gammaChanges.every((edge) => edges.has(edge)));
      return delta;
    },
    async walk(input, options) {
      const edition = parseEdition(input);
      const query = querySchema.parse(options);
      const trace = traceSchema.parse(await execute({ op: 'walk', edition, query }));
      checkTrace(edition, query, trace);
      return trace;
    },
  };
}
