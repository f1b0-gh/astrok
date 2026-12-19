import { campaign } from '@astrokjs/testing/campaign';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
const directory = 'examples/workspace/dist/';
const digest = async (path) =>
  createHash('sha256')
    .update(await readFile(directory + path))
    .digest('hex');
const build = await digest('astrok-deployment.json');
const guide = JSON.parse(await readFile(directory + 'okf/manifest.json', 'utf8')).documents.find(
  (doc) => doc.id === 'guide',
);
await campaign({
  claims: {
    article: { ...guide.metadata, path: guide.path, sourceRevision: await digest('okf/guide.md') },
    registered: ['oneSave'],
    scope: 'Workspace editor, synthetic local document',
  },
  required: ['edit("save")', 'edit("retry")', 'edit("search")'],
  fixture: () => ['examples/workspace/fixture.mjs'],
  spec: 'tests/editor.bombadil.ts',
  origin: 'http://127.0.0.1:4393/editor/' + (process.env.INJECT_FAULT ? '?duplicate=1' : ''),
  output: 'harness/exploration',
  build,
});
