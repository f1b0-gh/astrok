/** Observation adapters are supplied by each application. Keep drivers and fixtures out of page code. */
export interface Interaction {
  draft: string;
  revision: number;
  writes: number;
  preview?: string;
}
function requireProperty(ok: boolean, property: string) {
  if (!ok) throw new Error('Violated property ' + property);
}
export function preserved(before: Interaction, after: Interaction) {
  requireProperty(before.writes === after.writes, 'interaction.no-write');
  requireProperty(before.revision === after.revision, 'interaction.same-revision');
  requireProperty(
    before.draft === after.draft && before.preview === after.preview,
    'interaction.preserved',
  );
}
export function restored(opener: string, focused: string) {
  requireProperty(!!opener && opener === focused, 'dialog.focus');
}
export function approvedHits(base: string, approved: readonly string[], hits: readonly string[]) {
  const root = new URL(base);
  if (!root.pathname.endsWith('/')) throw new Error('Expected deployment base ending in /');
  const allowed = new Set(approved.map((url) => new URL(url, root).href));
  for (const hit of hits) {
    const url = new URL(hit, root);
    requireProperty(
      url.origin === root.origin && url.pathname.startsWith(root.pathname) && allowed.has(url.href),
      'search.approved',
    );
  }
}
export function identicalRetry(first: Uint8Array, retry: Uint8Array) {
  requireProperty(
    first.length > 0 && first.length === retry.length && first.every((v, i) => v === retry[i]),
    'command.retry-identical',
  );
}
export function singleEffect(start: number, end: number, effects: number) {
  requireProperty(end === start + 1 && effects === 1, 'command.exactly-once');
}
export function revoked(access: boolean, writeAccepted: boolean) {
  requireProperty(!access && !writeAccepted, 'access.revoked');
}

type Kind = 'browser' | 'generated' | 'replay' | 'proof';
export interface Check {
  test: string;
  revision: string;
  tool: string;
  toolVersion: string;
  kind: Kind;
  scope: string;
}
export interface Observation extends Check {
  property: string;
  implementation: string;
  article: string;
  sourceRevision: string;
  result: 'passed' | 'failed';
}
interface Article {
  path: string;
  sourceRevision: string;
  properties?: unknown;
  verification?: unknown;
}
function identifiers(value: unknown, article: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string' && v.length))
    throw new Error(article + ' – invalid identifiers');
  return [...new Set<string>(value)];
}

/** Call with reviewed registrations and observations. Metadata can only select existing checks. */
export function inventory(
  articles: readonly Article[],
  registry: ReadonlyMap<string, readonly Check[]>,
  implementation: string,
  observations: readonly Observation[],
) {
  return articles.flatMap(({ path, sourceRevision, properties, verification }) => {
    const ids = identifiers(properties, path);
    const tools = identifiers(verification, path);
    const available = new Set<string>();
    const rows = ids.flatMap((property) => {
      const checks = registry.get(property);
      if (!checks?.length) throw new Error(path + ' – unknown property ' + property);
      const selected = checks.filter((check) => !tools.length || tools.includes(check.tool));
      if (!selected.length) throw new Error(path + ' – no matching verifier for ' + property);
      return selected.map((check) => {
        available.add(check.tool);
        const related = observations.filter(
          (o) =>
            o.article === path &&
            o.property === property &&
            o.test === check.test &&
            o.kind === check.kind &&
            o.tool === check.tool,
        );
        const current = related.filter(
          (o) =>
            o.sourceRevision === sourceRevision &&
            o.implementation === implementation &&
            o.revision === check.revision &&
            o.toolVersion === check.toolVersion &&
            o.scope === check.scope,
        );
        const result = current.some((o) => o.result === 'failed')
          ? 'failed'
          : current.some((o) => o.result === 'passed')
            ? 'passed'
            : related.length
              ? 'stale'
              : 'untested';
        const { test, revision, tool, toolVersion, kind, scope } = check;
        return {
          article: path,
          sourceRevision,
          property,
          implementation,
          test,
          revision,
          tool,
          toolVersion,
          kind,
          scope,
          result,
        };
      });
    });
    for (const tool of tools)
      if (!available.has(tool)) throw new Error(path + ' – unknown verifier ' + tool);
    return rows;
  });
}
