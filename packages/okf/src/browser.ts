// No Node, Solid or graph dependencies. Applications supply public context only.
export interface SearchEntry {
  id: string;
  title: string;
  url: string;
  summary: string;
  text: string;
}
export function searchIndex(input: unknown, query: string): string[] {
  if (!Array.isArray(input)) throw new TypeError('Expected a search index');
  const term = query.trim().toLowerCase();
  const ids: string[] = [];
  for (const entry of input) {
    if (
      !entry ||
      typeof entry !== 'object' ||
      !['id', 'title', 'url', 'summary', 'text'].every((k) => typeof entry[k] === 'string')
    )
      throw new TypeError('Invalid search entry');
    if ([entry.title, entry.summary, entry.text].some((s) => s.toLowerCase().includes(term)))
      ids.push(entry.id);
  }
  return ids;
}

export interface KnowledgeContext {
  version: string | number;
  locale: string;
  capabilities: readonly string[];
}
export interface ArticleVariant {
  topic: string;
  versions: readonly (string | number)[];
  locale: string;
  requires?: readonly string[];
}
/** Ordered alternatives are explicit. There is no implicit latest-version fallback. */
export function resolveArticle<T extends ArticleVariant>(
  articles: readonly T[],
  topic: string,
  context: KnowledgeContext,
  fallback?: (context: KnowledgeContext) => readonly KnowledgeContext[],
): T | undefined {
  const matches = (c: KnowledgeContext) =>
    articles.find(
      (a) =>
        a.topic === topic &&
        a.versions.includes(c.version) &&
        a.locale === c.locale &&
        (a.requires ?? []).every((k) => c.capabilities.includes(k)),
    );
  const exact = matches(context);
  if (exact || !fallback) return exact;
  let match: T | undefined;
  for (const alternate of fallback(context)) {
    match = matches(alternate);
    if (match) break;
  }
  return match;
}

export interface PublicExample<T> {
  id: string;
  inputs: T;
}
/** Only the reviewed identifier crosses the tab boundary. A URL cannot supply arbitrary inputs. */
export function exampleLink(
  base: string,
  id: string,
): { href: string; target: '_blank'; rel: 'noopener' } {
  if (!/^\/(?!\/)[^?#\\]*\/$/.test(base) && base !== '/')
    throw new Error('Expected a local base ending in /');
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(id)) throw new Error('Invalid example ID');
  return { href: base + '#example=' + id, target: '_blank', rel: 'noopener' };
}
export function exampleInputs<T>(
  examples: readonly PublicExample<T>[],
  hash: string,
): T | undefined {
  return examples.find((e) => hash === '#example=' + e.id)?.inputs;
}

export interface Evidence {
  claim: string;
  kind: string;
  sourceId: string;
  version: string | number;
  tool: string;
  toolVersion: string;
  scope: string;
}
/** Relevance is explicit. Never drop older evidence or infer a claim's truth. */
export function evidenceFor(
  input: unknown,
  version: string | number,
): Array<Evidence & { stale: boolean }> {
  if (!Array.isArray(input)) throw new TypeError('Expected evidence records');
  return input.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new TypeError('Invalid evidence');
    const entry: Record<string, unknown> = { ...item };
    const field = (key: string): string => {
      const value = entry[key];
      if (typeof value !== 'string' || !value.trim())
        throw new TypeError('Invalid evidence ' + key);
      return value;
    };
    const revision =
      typeof entry.version === 'number' && Number.isSafeInteger(entry.version)
        ? entry.version
        : field('version');
    return {
      claim: field('claim'),
      kind: field('kind'),
      sourceId: field('sourceId'),
      version: revision,
      tool: field('tool'),
      toolVersion: field('toolVersion'),
      scope: field('scope'),
      stale: revision !== version,
    };
  });
}
