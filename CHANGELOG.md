# Changelog

## 0.2.0-beta.4

- The workspace uses `css-select` 7.0.0 under SVGO and locks `domutils` to 4.1.2 and
  `postcss-selector-parser` to 7.2.1. Existing Astro projects need the root override in the
  [Astro package instructions](packages/astro/README.md#install-in-an-astro-project).
- The eight core packages share the same exact version. Their runtime APIs are unchanged.

## 0.2.0-beta.3

- **Breaking change.** Publication now excludes `status: draft` and allows common image extensions
  by default. Use `includeDrafts` and `includeAsset` to customize these defaults. The source reader
  still returns the entire bundle.
- Declare exact application paths with `appRoutes`. Strict link checks now cover raw HTML anchors
  and images. URL rewriting preserves surrounding Markdown, including Starlight directives.
- Render a single top-level title on story reports while keeping the original Markdown downloads.
- Resolve an uncertain command with `queue.reconcile` after checking its outcome on the server.

## 0.2.0-beta.2

- **Breaking change.** Mark executable tables with `atka-table`. The workspace editor ignores
  `lo-spec-table`. Worker integrations can use `isAtkaTable` from `@astrokjs/worker/spec`.
- Generate a new web report with the Atka host and review it with `@astrokjs/testing/examples`. Only
  `atka-native/1` reports can issue receipts. Existing `lo-spec-native/1` receipts are stale. Rerun
  the examples and keep their original reports private.
- Pin `parse5` to 8.1.1. Use the root overrides in the installation guide for transitive copies.
- Update the eight core packages together. The semantic reader keeps its independent version.

## @astrokjs/semantic 0.1.0-beta.1 — 2026-12-21

- Read approved editions from JSON or compile them from annotated OKF Markdown with Node 26.
- Compare claims and evidence across revisions or time cutoffs. Follow cited links through the
  native Rust reader or an optional WebAssembly worker.
- Build the ferry and withdrawal examples as static sites. Both use synthetic data.
- The npm beta includes JavaScript and declarations. The engine is built separately from source.
  Independent host adoption is pending. The eight core packages keep their current versions.

## 0.2.0-beta.1 — 2026-12-19

- Use Node 26 for development, examples and CI. The eight public packages accept Node 24 and 26.
- Update Starlight to 0.43.3, the Markdown renderer to 7.4.0, the axe Playwright integration to
  4.14.1 and Node types to 26.6.12.
- Pin both SVGO selector paths to `css-what` 8.1.0 in the workspace and independent consumer. Update
  `semver` to 7.8.6. In an existing npm project, set the selector override at the project root as
  described in the [installation guide](knowledge/getting-started.md#use-it-in-your-astro-project).

## 0.1.0-beta.2 — 2026-12-19

This beta adds four optional packages for interactive applications. Keep the eight package versions
aligned and use Node 24.

- Render whole guides and individual sections from one validated OKF bundle. Select help by version,
  language and available features. Generate local search data and a deployment manifest for static
  hosts.
- Use ordered writes and mobile controls in `@astrokjs/runtime`. Use the new `@astrokjs/worker`
  package for revisioned reads, cancellation and search.
- Add `@astrokjs/testing` for interaction properties and reviewed claim inventories. Its Node-only
  `/examples` export checks native lo-spec web results against the complete reviewed case list and
  the implementation inputs. Keep the verifier and raw reports on the build machine.

- Add `@astrokjs/syntax` for Rust source references and opt-in incremental Markdown editing. The
  workspace editor loads the syntax worker only when a writer opens the outline. It preserves scroll
  and reuses unchanged rows when the document changes.
- Add the optional `@astrokjs/pwa` package. Generate a standalone manifest and scoped service worker
  from reviewed deployment files. Verify cached assets before activating an update and keep
  registration under application control.
- Update the workspace Solid runtime, renderer and signals to 2.0.5 and the native compiler to
  2.0.4. Keep the Vite plugin at 3.0.1 and the existing Solid peer minimums at ^2.0.1.

**Compatibility.** Projects upgrading from beta.1 need Solid peers compatible with `^2.0.1` for
Solid features. Hypermedia uses registered callbacks and trusted fragments. The earlier removal of
`compileAttribute` still applies. Use whole-state validation for rules spanning multiple fields.
Field updates validate only the selected branch. See the
[runtime guide](packages/runtime/README.md).

## 0.1.0-beta.1 — 2026-11-21

First npm prerelease under the `next` tag.

- Accept compatible Astro `^7.4.13` and Starlight `^0.43.1` peer updates while keeping exact
  versions in the workspace.
- Recover hypermedia bindings after partially applied patches and refresh only affected bindings.
  Parse SSE chunks without per-byte JavaScript arrays while retaining byte limits, UTF-8 validation
  and cancellation.
- Move the complete installation recipe into the getting-started guide, add security/contribution
  guidance and issue templates, and preserve runtime source attribution in a packaged notice.

- Move public packages and examples to the `@astrokjs` npm scope. Update imports, workspace
  dependencies and tarball installation instructions together. Add repository metadata and explicit
  public access for future npm releases.

- Introduce Astrok on the demo homepage with installation and source discovery. Enable the demo's
  JSON graph and `llms.txt`, with deployment-aware agent prompts.
- Explain hosted service limits and Solid loading modes, simplify navigation and use English
  throughout the design preview.
- Bundle licensed font assets in the theme, replacing Google Fonts requests.

- Remove Astrok ownership marker copies from deployed Astro output while retaining generated-source
  markers for repeat builds. Complete the plain-mode README quickstart with a Markdown renderer,
  page route and Git ignore guidance.

- **Breaking:** Astro integration setup/build now rejects invalid internal links by default,
  reporting source paths and lines before changing generated output. Set `strictLinks: false` for
  the previous warning-only behavior. Low-level `loadSite`/`generateSite` helpers support opt-in
  strict checking. Development source errors preserve valid output and recover after repairs.

- Add opt-in `createFieldState` with independently validated root fields. `updateField` and its
  `data-bind` path copy and validate only the changed branch, avoiding work on unrelated large
  datasets. The existing whole-state API retains cross-field validation and atomic updates.

- **Breaking:** replace executable hypermedia attributes with typed, registered JavaScript handlers.
  Effects declare their watched state keys. Remove `compileAttribute`, its expression types and the
  runtime Acorn/Zod dependencies; no `unsafe-eval` is required. Initial and fetched bindings are
  tested under strict CSP. See the runtime README for migration instructions.
- Avoid rescans for rendered attributes/text and handle empty or rejected number input without
  uncaught listener errors.
- Remove the incomplete HTML filter. Hypermedia fragments are trusted application code and are not
  sanitized; native handlers and nested templates are preserved.
- Default graph and SQLite generation to opt-in. The documentation example explicitly enables its
  JSON graph. Enable SQLite with `sqlite: true`, `--sqlite`, or `OKF_SQLITE=1` in the documented
  entry points.
- Add strict internal-link checks for all maintained knowledge bundles in CI.
- Consume built package exports from root tools/tests; remove forwarding folders and legacy
  generated-output adoption. Rename `ressources/` to `resources/`.
- Align runtime description and Node 24 engines, preserving its MIT attribution. Add runtime
  formatting checks and broader parser/browser regressions.
- Update Solid 2.0.0 documentation and add the release procedure.

## 0.1.0 — development baseline

Local workspace packages for OKF parsing/publication, Astro and Solid 2 rendering, shared runtime
and theme. Includes the plain workspace and optional Starlight consumer, deterministic graph
compilation and packed-consumer verification. This entry records the development baseline, not an
npm publication.
