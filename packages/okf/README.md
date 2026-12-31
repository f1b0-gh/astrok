# @astrokjs/okf

Read OKF 0.3 bundles, publish their Markdown sources and build an optional graph. Unknown types and
nested metadata are preserved. Markdown without a non-empty `type` is skipped with a warning; root
indexes and logs remain separate document kinds. Malformed YAML is an error.

[Architecture](ARCHITECTURE.md)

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

## Publication options

These options are new in 0.2.0-beta.3. Version 0.2.0-beta.2 copies drafts and all non-hidden assets
and checks Markdown links and images only. Keep private material out of the bundle in all versions.

`readBundle(root)` still reads the complete bundle. The site helpers and Astro integration apply the
following publication settings. Share them between the integration and any plain Astro route that
calls `loadSite` or `compileKnowledge`.

```js
const publication = {
  includeDrafts: false,
  includeAsset: (path) => /\.(png|webp|pdf)$/i.test(path),
  appRoutes: ['/editor/'],
  strictLinks: true,
};
```

- `includeDrafts: true` opts into publishing documents with `status: draft`. Other statuses and
  unknown metadata are preserved. The optional `policy` callback still sees the full snapshot.
- Without `includeAsset`, Astrok publishes AVIF, GIF, JPEG, JPG, PNG, SVG and WebP files by
  extension, ignoring case. The synchronous predicate replaces that list and receives a
  bundle-relative path. Review the files themselves, especially SVG. Images can be published even if
  only drafts reference them.
- `appRoutes` lists exact root-relative paths before adding the deployment base. A link to
  `/editor/?mode=edit#title` matches `/editor/`. A link to `/editor/new/` needs its own entry.
  Bundle targets take precedence. The host owns the route and its fragments.
- `strictLinks: true` rejects missing published targets, missing Markdown headings, invalid URL
  encoding and paths that escape the bundle before changing generated output. Diagnostics include
  source paths and lines. Astrok checks Markdown links and images, including references, and raw
  HTML `<a href>` and `<img src>`. It leaves other attributes, generated links and external URL
  availability to the host. Markdown syntax outside changed destinations passes to the renderer
  unchanged. Use trusted sources. Astrok does not sanitize HTML.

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
When reading from disk, `publishIndex` uses the publication defaults. For custom selection, pass the
bundle returned by `generateSite` or `readPublication`. An explicit `bundle` is published as
supplied. Low-level publication writes known filenames, so supply a dedicated generated public tree.

The graph includes concept references from OKF path fields, with the field name in each evidence
record. Relative paths start at the containing file; unversioned and <=0.2 bundles may fall back to
the bundle root. SQLite schema 3 migrates the previous evidence table; JSON snapshots use schema 2
and readers still accept schema 1. Index/log navigation nodes are not concepts.

Build with Node 26 and `npm run build --workspace=@astrokjs/okf` before packing. The package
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
  appRoutes: ['/editor/'],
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
