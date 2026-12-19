# @astrokjs/okf

Read OKF 0.3 bundles, publish their Markdown sources and build an optional graph. Unknown types and
nested metadata are preserved. Markdown without a non-empty `type` is skipped with a warning; root
indexes and logs remain separate document kinds. Malformed YAML is an error.

The root exports `readBundle`, `parseSource` (`parseDocument` is an alias), `readMetadata`, URL
helpers and Markdown inspection. `parseSource` returns `{ document, errors, warnings }`; `document`
is null for skipped Markdown.

`readMetadata(metadata, { now })` accepts singleton list fields and derives `trustTier`,
`freshness`, `status` and `current` without changing the input. Only verification events at or after
`generated.at` count. Unparseable deadlines return `freshness: 'malformed'`. It does not execute
computations or attest values.

`@astrokjs/okf/site` exports `loadSite({ root, base, strictLinks })`, returning
`{ bundle, documents, manifest, pages, raw }`. Documents contain source IDs, metadata, transformed
Markdown bodies without frontmatter, page URLs and raw source URLs. A plain Astro route can render
those bodies using its Markdown renderer. `generateSite` also accepts `docsDir`, `publicDir` and
`presentation: 'plain' | 'starlight'` and publishes raw sources and the manifest; plain mode skips
generated Starlight content. URL prefixes do not change disk paths: `/portal/okf/topic.md` is still
published at `publicDir/okf/topic.md`.

`strictLinks: true` makes `loadSite` and `generateSite` reject unresolved local links, missing
headings, malformed URLs and paths that escape the bundle. Diagnostics include source paths and line
numbers. Validation happens before claiming or changing generated output, so rejected edits preserve
the last good publication. External URLs are not fetched or checked for availability.

The low-level helpers default to `strictLinks: false`, retaining link warnings in the returned
bundle. Other warnings, such as skipped untyped Markdown, remain non-fatal in strict mode. Unknown
OKF metadata and types are still preserved.

Outputs claim absent or empty directories with `.astrok-owned.json`; subsequent runs can prune those
directories. Existing directories without the marker, canonical source ancestors/descendants and
symbolic links are refused. Use fresh, dedicated generated output paths; do not add caller-authored
files to them.

`@astrokjs/okf/graph` exports the SQL-free graph and Node publication helpers.
`@astrokjs/okf/sqlite` explicitly loads the optional SQLite WASM dependency. `publishIndex()`
defaults to SQL-free JSON publication; opt in with `publishIndex({ sqlite: true })`. Install with
`npm ci --omit=optional` to omit optional dependencies, including SQLite (and optional hypermedia
dependencies). These are Node build/query entry points and must remain off browser import graphs.
Low-level publication writes known filenames, so supply a dedicated generated public tree.

The graph includes concept references from OKF path fields, with the field name in each evidence
record. Relative paths start at the containing file; unversioned and <=0.2 bundles may fall back to
the bundle root. SQLite schema 3 migrates the previous evidence table; JSON snapshots use schema 2
and readers still accept schema 1. Index/log navigation nodes are not concepts.

Build with Node 24 and `npm run build --workspace=@astrokjs/okf` before packing. The package
contains executable ESM plus generated declarations, including an explicit declaration-specifier
rewrite after TypeScript compilation. Parser/site JavaScript remains maintained JavaScript; graph
TypeScript is not duplicated.

The graph entry point also exports `OKF_SPEC` and the Node filesystem helpers `atomicWrite`,
`assertOutside` and `physicalPath` used by the repository CLI. The SQLite entry point exports
`migrate` and `SCHEMA_VERSION` for migration verification. Repository scripts and tests consume
these emitted package exports.

## Reviewed knowledge in applications

Use the same policy for Astro and for direct calls to `loadSite`, `generateSite` and
`compileKnowledge`. The callback receives a detached bundle with documents, metadata, assets and
diagnostics. Throw a source-specific error or return false to stop before generation. The callback
may be asynchronous. Skipped files are identified in warnings. Metadata remains open by default.

```js
import { compileKnowledge } from '@astrokjs/okf/site';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
const markdown = await createMarkdownProcessor();
const policy = ({ documents, assets }) => {
  for (const name of assets.keys()) throw Error('Unexpected asset ' + name);
  if (!documents.some((d) => d.id === 'guide')) throw Error('Missing guide.md');
};
const guide = await compileKnowledge({
  policy,
  base: '/portal/',
  strictLinks: true,
  render: async (source) => (await markdown.render(source)).code,
});
const page = guide.get('guide');
const full = await page.render();
const aside = await page.render({ section: 'hosted-sample', heading: false, separateLinks: true });
```

Sections use top-level Markdown headings and include subordinate headings until the next peer.
Missing sections reject with the path and ID. Use `excerpt: true` for the first paragraph. Render
only trusted content. Opening links separately preserves existing relationship attributes and adds
`noopener`. The caller decides which rendered fragments may enter the browser.

Enable `search: true` to publish `okf/search.json`. Fetch it on first input and pass the decoded
data and query to `searchIndex` from `@astrokjs/okf/browser`. It returns matching IDs. Keep normal
links for readers without JavaScript. The same browser module exports `resolveArticle` for ordered
version, locale and capability matching with caller-defined fallbacks, `exampleLink` and
`exampleInputs` for explicit launches from a public catalog, and `evidenceFor` to retain claims,
source IDs, versions, tool provenance and scope while flagging older or mismatched evidence.
