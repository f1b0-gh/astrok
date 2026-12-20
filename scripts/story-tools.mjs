import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
export const root = fileURLToPath(new URL('../', import.meta.url));
export const manifest = 'crates/astrok-semantic/Cargo.toml';
export function run(program, ...args) {
  execFileSync(program, args, { cwd: root, stdio: 'inherit' });
}
export function prepareStory({ native = true, browser = false } = {}) {
  for (const workspace of ['okf', 'astro', 'testing', 'worker', 'semantic', 'example-story'])
    run('npm', 'run', 'build', '--workspace', '@astrokjs/' + workspace);
  if (native)
    run(
      'cargo',
      'build',
      '--locked',
      '--manifest-path',
      manifest,
      '--target-dir',
      'crates/astrok-semantic/target',
    );
  if (browser) {
    run(process.execPath, 'scripts/build-story-wasm.mjs');
    run(
      process.execPath,
      'node_modules/typescript/bin/tsc',
      '-p',
      'examples/story/tsconfig.client.json',
    );
  }
}
const dir = 'examples/story/tests';
export const suites = readdirSync(root + dir)
  .filter((f) => /^[a-z][a-z-]*\.test\.mjs$/.test(f))
  .map((f) => f.slice(0, -9))
  .sort();
export function testStory(selected) {
  run(
    process.execPath,
    '--test',
    '--test-concurrency=1',
    ...selected.map((name) => dir + '/' + name + '.test.mjs'),
  );
}
export function browserTests(args = []) {
  run(
    process.execPath,
    'node_modules/@playwright/test/cli.js',
    'test',
    '--config',
    'playwright.story.config.mjs',
    ...args,
  );
}
