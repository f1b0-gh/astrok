import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parse } from 'parse5';
import { buildStory } from '../../../scripts/build-story.mjs';

function elements(node) {
  return [node, ...(node.childNodes ?? []).flatMap(elements)].filter((n) => n.tagName);
}

async function verifyPages(out, files, base) {
  const pages = new Map();
  for (const path of files.keys()) {
    assert.doesNotMatch(
      path,
      /\.js$|\.wasm$|\.map$|\.sqlite$|public\.json|story\.json|search\.json|\.astrok-/,
    );
    if (!path.endsWith('.html')) continue;
    const page = await readFile(join(out, path), 'utf8');
    assert.doesNotMatch(page, /<script|okf_version:|type: (Scene|Finding)/);
    const tags = elements(parse(page));
    pages.set(path, tags);
    let level = 0;
    for (const node of tags.filter((n) => /^h[1-6]$/.test(n.tagName))) {
      const next = Number(node.tagName[1]);
      assert.ok(next <= level + 1);
      level = next;
    }
    assert.equal(tags.filter((n) => n.tagName === 'h1').length, 1, path);
  }
  for (const [path, tags] of pages) {
    for (const tag of tags.filter((n) => n.tagName === 'a')) {
      const href = tag.attrs.find((a) => a.name === 'href').value;
      const link = new URL(href, 'http://story.test' + base + path.replace(/index.html$/, ''));
      assert.equal(link.origin, 'http://story.test');
      assert.ok(link.pathname.startsWith(base), href);
      const target =
        link.pathname.slice(base.length) + (link.pathname.endsWith('/') ? 'index.html' : '');
      assert.ok(files.has(target), href);
      if (link.hash)
        assert.ok(
          pages
            .get(target)
            .some((n) =>
              n.attrs.some(
                (a) => a.name === 'id' && a.value === decodeURIComponent(link.hash.slice(1)),
              ),
            ),
          href,
        );
    }
  }
}

test('static_reader_answers_six_questions', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'story-static-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const out = join(directory, 'public');
  for (const [caseId, cuts, base] of [
    ['ferry', ['r1'], '/'],
    ['ferry', ['r1', 'r3'], '/lab/'],
    ['ferry', ['r3', 'r6'], '/lab/'],
    ['withdrawal', ['initial', 'confirmed'], '/lab/'],
    ['withdrawal', ['confirmed', 'deadline'], '/'],
  ]) {
    const files = await buildStory({ caseId, cuts, base, out });
    await verifyPages(out, files, base);
    for (const [index, cut] of cuts.entries()) {
      const prefix = cuts.length === 1 ? '' : index === 0 ? 'before' : 'after';
      const article = caseId === 'ferry' ? 'accounts.md' : 'review.md';
      for (const name of ['index.md', article])
        assert.deepEqual(
          await readFile(join(out, prefix, 'okf', name)),
          await readFile(join(import.meta.dirname, '../fixtures', caseId, cut, 'knowledge', name)),
        );
    }
    const html = await readFile(join(out, 'index.html'), 'utf8');
    if (cuts[0] === 'r1' && cuts.length === 2) {
      assert.match(html, /The harbor nurse logged six patients/);
      assert.match(html, /href="\/lab\/after\/accounts\/#manifest"/);
      assert.doesNotMatch(html, /before\/accounts\/#manifest|decision-6|gap challenge/);
      const before = await readFile(join(out, 'before/index.html'), 'utf8');
      assert.doesNotMatch(before, /passenger-list|emergency sailing/);
    } else if (cuts[0] === 'r1') {
      assert.match(html, /Revision 1/);
      assert.match(html, /porter heard/i);
      assert.match(html, /baker saw/i);
      assert.match(html, /scene:challenges/);
      assert.doesNotMatch(html, /passenger-list|decision-3|emergency sailing/);
    } else if (cuts[0] === 'r3') {
      assert.match(html, /return/i);
      assert.match(html, /Revision 6/);
    } else if (cuts[0] === 'initial') {
      assert.match(html, /unknown/);
      assert.match(html, /violated/);
      assert.match(html, /09:04:05/);
      assert.match(html, /09:12:00/);
      const early = await readFile(join(out, 'before/index.html'), 'utf8');
      assert.match(early, /dispatch alone cannot establish/);
      assert.match(early, /What would distinguish them/);
      assert.match(early, /receipt and an independent readback together/);
      const later = await readFile(join(out, 'after/index.html'), 'utf8');
      assert.match(later, /v42/);
      assert.match(later, /op17/);
      assert.match(later, /resolved/);
      assert.match(later, /Synthetic evidence/);
    } else {
      assert.match(html, /09:06:01/);
      assert.match(html, /satisfied/);
    }
  }
});
