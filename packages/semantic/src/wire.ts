export const editionBytes = 1024 * 1024;
const encoder = new TextEncoder();
export const encoded = (s: string) => encoder.encode(s).length;

// JSON.parse discards repeated keys. Check decoded property names while the tokens
// still exist, including equivalent spellings with Unicode escapes.
export function readJson(input: Uint8Array | string, limit: number): unknown {
  if (input.length > limit || (typeof input === 'string' && encoded(input) > limit))
    throw new Error('LimitExceeded');
  const text =
    typeof input === 'string'
      ? input
      : new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(input);
  const stack: Set<string>[] = [];
  const integers = new Set(['revision', 'order', 'sourceLine', 'sourceColumn']);
  const integerToken = /\s*(?:0|[1-9]\d*|null)\s*(?=[,}])/y;
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}[\]]/gs)) {
    const token = match[0];
    if (token === '{' || token === '[') {
      if (stack.length >= 64) throw new Error('LimitExceeded');
      stack.push(new Set());
    } else if (token === '}' || token === ']') stack.pop();
    else if (token.endsWith(':')) {
      const names = stack.at(-1);
      const name: string = JSON.parse(token.slice(0, -1));
      if (!names || names.has(name)) throw new Error('Duplicate JSON key');
      names.add(name);
      // The integer grammar is checked on the token, before a long decimal
      // can be rounded to an accepted integer by JSON.parse.
      if (integers.has(name)) {
        integerToken.lastIndex = match.index + token.length;
        if (!integerToken.test(text)) throw new Error('Invalid integer');
      }
    }
  }
  return JSON.parse(text);
}
