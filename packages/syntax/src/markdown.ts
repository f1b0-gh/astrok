import { Edit, Language, Parser, type Tree } from 'web-tree-sitter';

export interface Block {
  kind: 'heading' | 'fence';
  /** UTF-16 offsets match textarea.setSelectionRange. End is exclusive. */
  start: number;
  end: number;
  line: number;
  label: string;
}

function position(text: string, index: number) {
  let row = 0,
    start = 0;
  for (let i = 0; i < index; i++)
    if (text.charCodeAt(i) === 10) {
      row++;
      start = i + 1;
    }
  return { row, column: index - start };
}

function edit(before: string, after: string) {
  let startIndex = 0,
    oldEndIndex = before.length,
    newEndIndex = after.length;
  while (startIndex < oldEndIndex && before[startIndex] === after[startIndex]) startIndex++;
  // Replacing an emoji can leave a common high surrogate at the edit boundary.
  if (startIndex && /[\uD800-\uDBFF]/.test(before[startIndex - 1]!)) startIndex--;
  while (
    oldEndIndex > startIndex &&
    newEndIndex > startIndex &&
    before[oldEndIndex - 1] === after[newEndIndex - 1]
  ) {
    oldEndIndex--;
    newEndIndex--;
  }
  if (oldEndIndex < before.length && /[\uDC00-\uDFFF]/.test(before[oldEndIndex]!)) {
    oldEndIndex++;
    newEndIndex++;
  }
  return new Edit({
    startIndex,
    oldEndIndex,
    newEndIndex,
    startPosition: position(before, startIndex),
    oldEndPosition: position(before, oldEndIndex),
    newEndPosition: position(after, newEndIndex),
  });
}

function outline(tree: Tree): Block[] {
  const blocks = tree.rootNode.descendantsOfType([
    'atx_heading',
    'setext_heading',
    'fenced_code_block',
  ]);
  if (blocks.length > 1024) throw RangeError('Outline exceeds 1024 blocks');
  return blocks.map((node) => {
    const fence = node.type === 'fenced_code_block';
    const text = node.childForFieldName(fence ? 'info_string' : 'heading_content')?.text.trim();
    return {
      kind: fence ? 'fence' : 'heading',
      start: node.startIndex,
      end: node.endIndex,
      line: node.startPosition.row + 1,
      label: text?.slice(0, 120) || (fence ? 'Code block' : 'Heading'),
    };
  });
}

/** One document per parser. Pass trusted grammar bytes and a bundled runtime URL in workers. */
export async function markdownDocument(grammar: Uint8Array, runtimeUrl?: string) {
  await Parser.init(runtimeUrl ? { locateFile: () => runtimeUrl } : undefined);
  const language = await Language.load(grammar);
  const parser = new Parser();
  parser.setLanguage(language);
  let current: Tree | undefined;
  let previous = '';
  let disposed = false;
  return {
    update(source: string): Block[] {
      if (disposed) throw Error('Document closed');
      if (source.length > 1024 * 1024)
        throw RangeError('Markdown draft exceeds 1048576 UTF-16 units');
      if (current && previous === source) return outline(current);
      // Edit a copy so a failed parse cannot corrupt the last accepted snapshot.
      const base = current?.copy();
      try {
        base?.edit(edit(previous, source));
        const next = parser.parse(source, base);
        if (!next) throw Error('Markdown parsing interrupted');
        current?.delete();
        current = next;
        previous = source;
        return outline(next);
      } finally {
        base?.delete();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      current?.delete();
      current = undefined;
      previous = '';
      parser.delete();
    },
  };
}
