# @astrokjs/semantic

Read and compare approved snapshots of a story. Each claim can reference a Markdown section,
supporting evidence and competing explanations. The host chooses which facts are visible and whether
two snapshots may be compared.

[Architecture](ARCHITECTURE.md)

This experimental beta targets Node 26 and ES modules. The exchange is `astrok-story/1`. Independent
production integrations are still being evaluated. Pin the version when exchanging editions between
applications.

```sh
npm install @astrokjs/semantic@0.1.0-beta.1
```

## Read an edition

Use `decodeEdition` on JSON bytes to check size, repeated keys and references before reading claims.
Use `parseEdition` if you already have a JavaScript value. Neither operation requires a native
binary.

```js
import { readFile } from 'node:fs/promises';
import { decodeEdition } from '@astrokjs/semantic';

const edition = decodeEdition(await readFile('story.json'));
for (const claim of edition.claims) {
  console.log(claim.id, claim.value, claim.sourceId);
}
```

Try the
[sample edition](https://github.com/f1b0-gh/astrok/blob/semantic-v0.1.0-beta.1/examples/story/fixtures/wire/r1.json)
as `story.json`. Treat every edition as a disclosure. Check its source and permissions before
sharing it. A scope identifier is descriptive and cannot grant access.

## Follow evidence

The npm archive includes JavaScript and type declarations. For comparison and traversal, pass an
engine to `createReader`. The native adapter runs a binary you supply. Build it from the
[matching source tag](https://github.com/f1b0-gh/astrok/tree/semantic-v0.1.0-beta.1) with Rust
1.99.1 from the repository root.

```sh
cargo build --locked --release --manifest-path crates/astrok-semantic/Cargo.toml
export ASTROK_SEMANTIC_BIN="$PWD/crates/astrok-semantic/target/release/astrok-semantic"
```

With the same sample and the `edition` above, find the incoming challenges to its first claim.

```js
import { createReader } from '@astrokjs/semantic';
import { nativeEngine } from '@astrokjs/semantic/node';

const reader = createReader(nativeEngine(process.env.ASTROK_SEMANTIC_BIN));
const trace = await reader.walk(edition, {
  layer: 'claims',
  start: 'desertion',
  direction: 'in',
  predicate: 'scene:challenges',
});
console.log(trace.nodes, trace.stopReason);
```

`reader.inspect(edition)` checks the edition with the engine. `reader.compare(before, after)`
reports differences in claims, evidence and links. The caller must authorize both views. A traversal
can stop at its depth, node or edge limit. An incomplete traversal cannot establish that no other
evidence exists.

## Optional integrations

- `@astrokjs/semantic/node` also provides `compileEdition` for approved OKF concepts. The optional
  [`x-astrok-story` extension](https://github.com/f1b0-gh/astrok/blob/semantic-v0.1.0-beta.1/examples/story/fixtures/author/knowledge/crossing.md)
  (version 1) attaches claims to headings and outgoing links to claims. The host supplies the
  edition context separately. Anyone with the Markdown source can read its full frontmatter.
- `@astrokjs/semantic/browser` provides `browserEngine`. The application supplies a loader for the
  WebAssembly implementation and manages its worker and lifetime.
- `@astrokjs/semantic/sqlite` provides a disposable question index using the optional OKF SQLite
  dependency. Keep the approved edition available for direct reads.

See the
[authoring and hosting example](https://github.com/f1b0-gh/astrok/tree/semantic-v0.1.0-beta.1/examples/story)
for synthetic sources, worker setup, limits and recovery.

## License

MIT or Apache-2.0, at your option.
