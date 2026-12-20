import { parseEdition, type Edition } from '@astrokjs/semantic';
import type { ApprovedSelection } from './approval.js';
import { digest } from './inventory.js';
import { prepare, type StagedReader } from './stage.js';

type ClaimKey = string;
type Dependency = `claim:${string}` | `source:${string}` | `anchor:${string}`;
export type Change = Dependency | 'context';
type Edges = Map<Dependency, Set<Dependency>>;

export interface DependencyIndex {
  readonly context: string;
  readonly fingerprints: Map<Dependency, string>;
  readonly consumers: Edges;
  readonly rows: Map<ClaimKey, string>;
  readonly recomputed: ClaimKey[];
  readonly checksum: string;
}

const hash = (value: unknown) => digest(JSON.stringify(value));

function checksum(index: Omit<DependencyIndex, 'checksum' | 'recomputed'>) {
  return hash([
    index.context,
    [...index.fingerprints],
    [...index.consumers].map(([key, consumers]) => [key, ...consumers]),
    [...index.rows],
  ]);
}

function closure(graph: Edges, roots: readonly Dependency[]) {
  const reached = new Set(roots);
  for (const key of reached) for (const next of graph.get(key) ?? []) reached.add(next);
  return reached;
}

// Follow reverse references through cycles. Superseded sources still need
// their old consumers invalidated when the source has disappeared.
export function affected(previous: DependencyIndex, changes: readonly Change[]): Set<ClaimKey> {
  if (changes.includes('context') || checksum(previous) !== previous.checksum)
    return new Set(previous.rows.keys());
  const roots = changes.filter((change): change is Dependency => change !== 'context');
  const keys = new Set<ClaimKey>();
  for (const key of closure(previous.consumers, roots)) {
    if (key.startsWith('claim:')) keys.add(key.slice('claim:'.length));
  }
  return keys;
}

function connect(graph: Edges, from: Dependency, to: Dependency) {
  const edges = graph.get(from) ?? new Set<Dependency>();
  edges.add(to);
  graph.set(from, edges);
}

// Keep only local fingerprints. No previous Markdown, claims, excerpts or
// approval decisions can flow from these private rows into the next export.
export function indexEdition(
  input: Edition,
  previous?: DependencyIndex,
  receipts: ReadonlyMap<string, string> = new Map(),
): DependencyIndex {
  const edition = parseEdition(input);
  const { scope, format, profile, priorPredicates, position } = edition;
  const context = hash([
    'story-dependencies/1',
    scope,
    format,
    profile,
    priorPredicates,
    position.kind,
    position.branch,
    edition.gamma,
  ]);
  const fingerprints = new Map<Dependency, string>();
  const consumers: Edges = new Map();
  const dependencies: Edges = new Map();
  function depends(on: Dependency, ref: Dependency) {
    connect(dependencies, on, ref);
    connect(consumers, ref, on);
  }
  for (const source of edition.sources) fingerprints.set(`source:${source.id}`, hash(source));
  for (const anchor of edition.anchors) {
    fingerprints.set(`anchor:${anchor.id}`, hash(anchor));
    depends(`anchor:${anchor.id}`, `source:${anchor.sourceId}`);
  }
  const links = new Map<string, Edition['links']>();
  for (const link of edition.links) {
    const list = links.get(link.from) ?? [];
    list.push(link);
    links.set(link.from, list);
  }
  for (const claim of edition.claims) {
    const key: Dependency = `claim:${claim.id}`;
    const outgoing = links.get(claim.id) ?? [];
    fingerprints.set(key, hash([claim, outgoing, receipts.get(claim.id)]));
    depends(key, `source:${claim.sourceId}`);
    for (const source of claim.support) depends(key, `source:${source}`);
    for (const gap of claim.gaps)
      for (const e of gap.explanations)
        for (const source of [...e.support, ...e.challenge]) depends(key, `source:${source}`);
    if (claim.replaces) depends(key, `claim:${claim.replaces}`);
    for (const link of outgoing)
      depends(
        key,
        fingerprints.has(`anchor:${link.to}`) ? `anchor:${link.to}` : `claim:${link.to}`,
      );
  }
  const rows = new Map<ClaimKey, string>();
  const recomputed: ClaimKey[] = [];
  let dirty: Set<ClaimKey> | undefined;
  if (previous && context === previous.context) {
    const changes = [...new Set([...previous.fingerprints.keys(), ...fingerprints.keys()])].filter(
      (key) => previous.fingerprints.get(key) !== fingerprints.get(key),
    );
    dirty = affected(previous, changes);
  }
  for (const { id } of edition.claims) {
    const row = previous?.rows.get(id);
    if (row && dirty && !dirty.has(id)) {
      rows.set(id, row);
      continue;
    }
    const inputs = [...closure(dependencies, [`claim:${id}`])].sort();
    rows.set(id, hash(inputs.map((key) => [key, fingerprints.get(key)])));
    recomputed.push(id);
  }
  const index = { context, fingerprints, consumers, rows, recomputed };
  return { ...index, checksum: checksum(index) };
}

// Every publication still passes the host approval and compilation gate.
// The optional comparison only reuses hashes of unchanged dependencies.
export async function rebuild(
  input: ApprovedSelection,
  previous: readonly DependencyIndex[] = [],
): Promise<StagedReader & { indexes: DependencyIndex[] }> {
  const staged = await prepare(input);
  try {
    const indexes = staged.views.map(({ edition }, i) => indexEdition(edition, previous[i]));
    return { ...staged, indexes };
  } catch (error) {
    await staged.dispose();
    throw error;
  }
}
