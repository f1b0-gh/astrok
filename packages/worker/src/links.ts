/** A disposable, directed preview of reviewed document links. Keep source IDs for unresolved links. */
export interface LinkEdit {
  id: string;
  /** Omit to delete this document. An empty list keeps the node. */
  targets?: readonly string[];
}

export function createLinkIndex() {
  const outgoing = new Map<string, Set<string>>();
  const incoming = new Map<string, Set<string>>();
  let current = -1;
  function apply(revision: number, edits: readonly LinkEdit[]) {
    if (!Number.isSafeInteger(revision) || revision <= current)
      throw new RangeError('Expected a new graph revision');
    const ids = new Set<string>();
    for (const edit of edits) {
      if (
        !edit ||
        typeof edit.id !== 'string' ||
        !edit.id ||
        ids.has(edit.id) ||
        (edit.targets !== undefined &&
          (!Array.isArray(edit.targets) || !edit.targets.every((s) => typeof s === 'string' && s)))
      )
        throw new TypeError('Invalid link edit');
      ids.add(edit.id);
    }
    for (const { id, targets } of edits) {
      for (const target of outgoing.get(id) ?? []) {
        const sources = incoming.get(target)!;
        sources.delete(id);
        if (!sources.size) incoming.delete(target);
      }
      if (!targets) {
        outgoing.delete(id);
        continue;
      }
      const links = new Set(targets);
      outgoing.set(id, links);
      for (const target of links) {
        const sources = incoming.get(target) ?? new Set<string>();
        sources.add(id);
        incoming.set(target, sources);
      }
    }
    current = revision;
  }
  function neighbors(id: string, direction: 'out' | 'in' = 'out') {
    if (!outgoing.has(id)) return [];
    const index = direction === 'out' ? outgoing : incoming;
    return [...(index.get(id) ?? [])].filter((target) => outgoing.has(target)).sort();
  }
  return {
    apply,
    neighbors,
    get revision() {
      return current;
    },
  };
}
