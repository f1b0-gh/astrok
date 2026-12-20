import { buildStory } from './build-story.mjs';
import { createServer } from 'node:http';
import { mkdtempDisposable, readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';

const files = new Map();
const types = {
  '.html': 'text/html; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.css': 'text/css',
};
const scratch = await mkdtempDisposable(join(tmpdir(), 'astrok-browser-'));
console.log('Story browser staging', scratch.path);
try {
  for (const [name, caseId, cuts] of [
    ['ferry', 'ferry', ['r1', 'r3']],
    ['lab', 'withdrawal', ['initial', 'confirmed']],
  ]) {
    const out = join(scratch.path, name);
    const base = '/' + name + '/';
    const inventory = await buildStory({ caseId, cuts, base, out, mode: 'explore' });
    for (const path of inventory.keys()) {
      files.set(base + path, { data: await readFile(join(out, path)), type: types[extname(path)] });
    }
  }
} finally {
  await scratch.remove();
}
createServer((req, res) => {
  let path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (path.endsWith('/')) path += 'index.html';
  const file = files.get(path);
  if (!file?.type) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': file.type, 'Cache-Control': 'no-store' }).end(file.data);
}).listen(4372, '127.0.0.1');
