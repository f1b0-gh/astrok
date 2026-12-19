import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { locateRustFunction } from '@astrokjs/syntax';
import { markdownDocument } from '@astrokjs/syntax/markdown';

const pin = { symbol: 'tell::response::hit', revision: 'a'.repeat(40) };
const fn = 'pub fn hit(chance:u8) -> bool {\n chance > 0\n}';
const source = (text, path = 'src/response.rs') => ({
  module: 'tell::response',
  path,
  source: text,
});

test('reviewed Rust item follows a move and rejects renames, ambiguity and changed bodies', async () => {
  const first = await locateRustFunction([source(fn)], pin);
  assert.equal(first.status, 'located');
  const bound = { ...pin, digest: first.location.digest };
  const moved = await locateRustFunction([source('// 🌲\n\n' + fn, 'src/new.rs')], bound);
  assert.deepEqual(moved, {
    status: 'located',
    location: { ...first.location, path: 'src/new.rs', startLine: 3, endLine: 5 },
  });
  for (const [text, reason] of [
    ['', 'missing'],
    [fn.replace('hit', 'miss'), 'missing'],
    [fn.replace('chance > 0', 'chance >= 0'), 'changed'],
    [fn + '\n' + fn, 'ambiguous'],
    [fn + 'fn half(', 'invalid-source'],
    [
      '// fn hit() {}\nconst X:&str="fn hit() {}"; impl S {fn hit(){}} fn nested(){fn hit(){}} m!{fn hit(){}}',
      'missing',
    ],
  ])
    assert.deepEqual(await locateRustFunction([source(text)], bound), { status: 'stale', reason });
  const inline = await locateRustFunction(
    [{ module: 'tell', path: 'src/lib.rs', source: 'mod response {\n' + fn + '\n}' }],
    bound,
  );
  assert.equal(inline.location.startLine, 2);
  assert.equal(
    (await locateRustFunction([source(fn), source(fn, 'src/alt.rs')], pin)).reason,
    'ambiguous',
  );
  for (const path of ['../leak.rs', '/tmp/leak.rs', 'src/a.rs?x', 'src/secret.md'])
    await assert.rejects(locateRustFunction([source(fn, path)], pin), TypeError);
  await assert.rejects(locateRustFunction([source(fn)], { ...pin, revision: 'main' }), TypeError);
});

test('incremental heading and fence ranges match a fresh Markdown parse after edits and undo', async () => {
  const grammar = await readFile(
    new URL(import.meta.resolve('@lumis-sh/wasm-markdown/tree-sitter-markdown.wasm')),
  );
  const doc = await markdownDocument(grammar);
  const draft = '# Café 🌲\r\n\r\n~~~rust\n# inside code\n~~~\n';
  const large = 'text 🌱\n\n'.repeat(10000) + '## End\n';
  try {
    assert.deepEqual(
      doc.update(draft).map((b) => b.kind),
      ['heading', 'fence'],
    );
    for (const text of [
      draft.replace('🌲', '🌱'),
      draft.slice(0, -4),
      draft,
      '',
      'Plain\n---\n',
      large,
      large.replace('End', '👋'),
      draft,
    ]) {
      const fresh = await markdownDocument(grammar);
      try {
        assert.deepEqual(doc.update(text), fresh.update(text));
      } finally {
        fresh.dispose();
      }
    }
    const fence = doc.update(draft)[1];
    assert.equal(draft.slice(fence.start, fence.end), '~~~rust\n# inside code\n~~~\n');
    assert.throws(() => doc.update('x'.repeat(1024 * 1024 + 1)), RangeError);
  } finally {
    doc.dispose();
  }
  assert.throws(() => doc.update(''), /closed/);
});
