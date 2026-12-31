# @astrokjs/syntax

Use the Node entry point to locate a reviewed Rust function for a source link. Supply the contents
of a trusted snapshot, a full commit ID and explicit file-to-module mappings. This package does no
repository discovery. The application controls which files can be published.

[Architecture](ARCHITECTURE.md)

```js
import { locateRustFunction } from '@astrokjs/syntax';

const result = await locateRustFunction(
  [{ path: 'src/response.rs', module: 'demo::response', source }],
  { revision, symbol: 'demo::response::hit', digest },
);
if (result.status === 'located') {
  const { path, startLine, endLine } = result.location;
  console.log(path + '#L' + startLine + '-L' + endLine);
}
```

Omit the SHA-256 digest on initial review. Pin the returned digest to detect later edits. It covers
exactly the Rust function item in UTF-8. Leading comments, attributes and other functions have
separate effects. Check the full reviewed inputs for proof claims. A match locates syntax only. A
proof checker and a reviewed binding to its result remain necessary. The resolver handles ASCII free
function paths, including inline modules, in files up to 4 MiB. It skips nested functions, macros
and methods and makes no configuration decisions. A missing, ambiguous or changed item or syntax
error yields a stale result.

## Optional draft outline

In a dedicated worker import `markdownDocument` from `@astrokjs/syntax/markdown`. Pass trusted
Markdown block grammar bytes as a Uint8Array and the bundled web-tree-sitter runtime WASM URL. Call
`update(text)` with successive full snapshots from one document. The session reuses its previous
tree. Each heading and fenced code block has a one-based line number and zero-based, end-exclusive
UTF-16 offsets. Call `dispose()` on release. The limit is 1,048,576 UTF-16 units and 1,024 blocks.
The [workspace worker](../../examples/workspace/src/client/outline.worker.ts) uses Vite asset URLs
and loads the grammar when a writer requests the outline.

Keep grammars pinned as executable assets. The workspace uses the MIT-licensed `web-tree-sitter`,
`@lumis-sh/wasm-rust` and `@lumis-sh/wasm-markdown` packages. Keep raw drafts local and insert
labels as text. Use the existing Markdown renderer and link validator for publication. A disabled
worker or missing grammar should leave ordinary editing intact.
