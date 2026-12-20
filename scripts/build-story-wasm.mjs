import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { resolve } from 'node:path';

const crate = 'crates/astrok-semantic';
const dir = crate + '/target';
const target = 'wasm32-unknown-unknown';
const output = 'examples/story/.generated/wasm';
const privatePaths = [
  homedir(),
  process.env.CARGO_HOME,
  process.env.RUSTUP_HOME,
  process.cwd(),
].filter((path) => path && path.length > 1);
const version = execFileSync('wasm-bindgen', ['--version'], { encoding: 'utf8' }).trim();
if (version !== 'wasm-bindgen 0.2.130') throw new Error('Expected wasm-bindgen-cli 0.2.130');
execFileSync(
  'cargo',
  [
    'build',
    '--locked',
    '--manifest-path',
    crate + '/Cargo.toml',
    '--lib',
    '--release',
    '--features',
    'browser',
    '--target-dir',
    dir,
    '--target',
    target,
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      CARGO_ENCODED_RUSTFLAGS: [
        '-C',
        'link-arg=--max-memory=67108864',
        ...privatePaths.map((path) => '--remap-path-prefix=' + resolve(path) + '=.'),
      ].join('\x1f'),
    },
  },
);

execFileSync(
  'wasm-bindgen',
  [resolve(dir, target, 'release/astrok_semantic.wasm'), '--target', 'web', '--out-dir', output],
  { stdio: 'inherit' },
);
const data = readFileSync(output + '/astrok_semantic_bg.wasm');
if (privatePaths.some((path) => data.includes(resolve(path))))
  throw new Error('Local path in browser binary');
const imports = WebAssembly.Module.imports(new WebAssembly.Module(data));
if (imports.some((item) => item.module.includes('wasi') || item.kind !== 'function'))
  throw new Error('Unexpected browser imports');
console.log({ bytes: data.byteLength, imports });
