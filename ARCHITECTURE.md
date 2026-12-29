# Architecture

Astrok publishes Markdown as Astro pages and raw sources. Solid 2 adds interactive components; a
graph index is optional.

| Package                                           | Responsibility                                                           |
| ------------------------------------------------- | ------------------------------------------------------------------------ |
| [`@astrokjs/okf`](packages/okf/README.md)         | Read OKF bundles, resolve links, publish sources and build graph indexes |
| [`@astrokjs/astro`](packages/astro/README.md)     | Astro integration and native Solid 2 rendering                           |
| [`@astrokjs/runtime`](packages/runtime/README.md) | Shared state, requests and optional hypermedia interactions              |
| [`@astrokjs/theme`](packages/theme/README.md)     | Styles, fonts, tokens and logos                                          |
| [`@astrokjs/worker`](packages/worker/README.md)   | Bounded computation and knowledge search                                 |
| [`@astrokjs/pwa`](packages/pwa/README.md)         | Application manifest, scoped offline cache and browser registration      |
| [@astrokjs/syntax](packages/syntax/README.md)     | Reviewed Rust source links and incremental Markdown outlines             |
| [`@astrokjs/testing`](packages/testing/README.md) | Interaction checks and claim inventories                                 |

Each site owns its Markdown bundle. `knowledge/` contains the Astrok user guide;
`examples/workspace/knowledge/` belongs to the workspace demo. The build derives pages, raw
Markdown, a discovery manifest and, when enabled, JSON/SQLite graphs. Generated files are
disposable; edits belong in the source bundle. Ownership markers stay beside generated sources but
are removed from the resolved Astro client output in `astro:build:generated`; only Astrok's own
marker copies in `okf/` and the enabled `graph/` publication are removed. The persisted ownership
signature retains `@astrok/okf` as its format identifier so existing generated directories remain
usable after the npm scope changes to `@astrokjs`. It is not a package import.

`readBundle` resolves the entire source tree. `readPublication` validates a detached snapshot with
the optional policy, excludes `status: draft` unless `includeDrafts` is set, and selects images by
extension unless `includeAsset` supplies a predicate. It then resolves links against the selected
files. Astro uses this snapshot for pages, raw exports, the manifest, search and graph outputs.
Direct `publishIndex` calls use the same defaults or accept an explicit snapshot.

The Markdown parser records destination offsets. The generator edits those spans and raw HTML anchor
and image URLs identified by parse5. Section rendering slices the rewritten source and retains
reference definitions. The host renderer handles extensions such as Starlight directives. Exact
`appRoutes` pathnames receive the deployment base without adding graph edges. The host validates
their existence and fragments.

Site publication supports `strictLinks: true` to reject resolved-link diagnostics before touching
generated output. The Astro integration enables it by default; `strictLinks: false` restores
warning-only behavior. Development errors preserve the previous output and recovery reloads the
page. Low-level helpers default to warnings; strictness is a publishing policy, not a change to OKF
conformance. Unrelated metadata warnings remain advisory, and external URLs are not fetched.

Astro builds Solid components for the server and browser. Components render to HTML on the server;
`client:*` directives opt into browser hydration. The workspace's hypermedia demo uses a separate
Solid client build. Both paths are shown in [the workspace example](examples/workspace/README.md).

Graph indexes retain source references and authored relationships. They can be rebuilt from the
Markdown; they do not generate claims or execute its contents. The
[graph example](examples/graph/README.md) demonstrates typed relationships.

## Review decisions (2026-11-21)

The optional hypermedia entry point executes trusted application code. It does not sanitize HTML;
native handlers, URLs and nested templates remain intact. Same-origin request policy and protected
Solid roots constrain ownership, not trust. Bindings name callbacks in a per-instance `handlers`
registry. Application bundlers compile those callbacks as ordinary JavaScript; the browser never
compiles attribute strings. The registry and effect watch lists are snapshotted at creation. Unknown
names fail, including in HTML received over SSE or fetch; fragment producers must use the receiving
application's registered names.

Value handlers read reactive state. Event/effect handlers mutate validated drafts synchronously;
effects explicitly declare root state keys to watch. `data-bind` retains state-path syntax. This
replaces executable attributes and removes the Acorn dependency and `compileAttribute` export.
Runtime transport validation uses ordinary checks instead of Zod's optional JIT; applications
configure their own decoders for CSP. Both initial and fetched bindings are tested with an enforced
`script-src 'self'` policy, without `unsafe-eval` or `unsafe-inline`. CSP configuration for other
Astro features remains the site's responsibility. Render-only mutations do not rescan the region.

HTML patches are not atomic: a later target may fail after earlier mutations. Binding cleanup and
refresh therefore run even when patching throws. Refreshes are local to affected elements; unrelated
regions keep their existing reactive subscriptions. Normal state changes still notify all bindings
that depend on the changed values.

`createSharedState` validates the complete candidate and decoder output before committing, including
cross-field invariants and schema transformations. This remains proportional to total state size.
`createFieldState` is an explicit alternative for a fixed set of independently validated root
fields; it cannot enforce cross-field invariants. Its `updateField` copies, validates and replaces
only the selected branch. Hypermedia `data-bind` uses that capability when available, so a small
form edit does not traverse an unrelated large dataset. Nested bindings pay for their containing
root field. Full `update`/`patch` and event/effect handlers retain whole-state atomic validation.
Both APIs preserve pending-write ordering, decoder-output isolation and owner cleanup.

Package exports are the integration boundary for repository scripts and tests. There are no
forwarding trees or legacy output-adoption layer. Adapted runtime code and its MIT attribution
remain in this repository; those source-history references do not require sibling checkouts.

Graph and SQLite generation are explicit opt-ins. The documentation example chooses a JSON graph;
the workspace demo also enables JSON discovery, with SQLite disabled. SQLite is an optional
dependency and can be omitted at installation. Strict internal-link validation is an Astro
publishing default and repository CI policy, distinct from minimum OKF conformance and
forward-compatible metadata handling.

Theme fonts are self-hosted WOFF2 assets compiled from pinned Fontsource build dependencies. The
theme tarball includes the selected weights, Unicode ranges and original OFL notices; consumers need
no font package or third-party font service. Astro/Vite owns the final hashed, base-aware asset
URLs.

## Applications with integrated knowledge

The optional publication policy validates a complete snapshot before the site generator claims
output. Astro passes the approved bundle to graph generation. A fresh SQLite image prevents removed
text leaking through free pages. The original source, canonical links and Markdown structure feed
compiled articles and the optional search index. The browser entry point is independent of Node,
Solid and SQLite. A static page can use compiled knowledge without shipping any script.

The optional deployment manifest describes a dedicated public build directory. The OKF renderer and
the deployment writer use the already locked parse5 HTML parser directly to handle nested links and
inline script text without regular expressions. The host trusts the manifest, verifies identity
bytes and owns the API namespace. The manifest provides integrity checks within a build, not a
signature. Build private state elsewhere.

The runtime separates replaceable reads from scoped FIFO writes. The application supplies the
encoder, the transport and the public context for choosing articles. Only the server can decide
authorization, conflicts, durable receipt retention and transactional side effects. Unknown delivery
pauses the scope. A retry sends the original bytes. Alternatively, `reconcile` provides the request
ID to a host check. Confirmation discards dependent writes and releases just that scope. Failed
checks preserve the paused write.

The optional runtime mobile entry point owns DOM gestures, sheet focus, dialog return and foreground
events. Its surface keeps the center in drawing coordinates across viewport changes. Applications
supply connection state, revision validation, accessible alternatives to gestures and explicit
retry. The static article path imports none of these controls.

## Background computations and interaction tests

The optional [worker](packages/worker/README.md) package schedules reviewed JSON tasks. Workers
never receive command queues, seat tokens or verification bindings. Dedicated editing and knowledge
workers start on demand. The workspace uses the Markdown parser inside its preview worker and keeps
draft text, focus and receipts on the page. The development-only
[testing package](packages/testing/README.md) checks observable interactions and associates reviewed
metadata with scoped evidence. The application owns the fixtures, allowed origins and authority
checks. Generated actions and private traces stay outside browser distributions.

The optional [PWA package](packages/pwa/README.md) publishes a manifest and a service worker after
the static inventory is available. The application chooses public assets, a launch page and an
optional offline fallback. Registration is explicit. Each scoped cache version is verified before
activation. Room data and writes stay with the application.

## Source references and draft structure

The optional [syntax package](packages/syntax/README.md) resolves qualified Rust functions from
explicitly reviewed files supplied by the publisher. The result is a source location or a stale
reference. Proof results, immutable revision selection and approval for publication belong to the
consuming project.

The editor loads a separate Markdown worker on opening the outline. Each editor owns one parser and
one active request. Rapid input replaces only the pending snapshot. The worker edits the previous
syntax tree to match the next snapshot, so skipped revisions and idle restarts require no delta
recovery. The editor keeps the previous outline visible while a request is pending and blocks
navigation to outdated text. It checks the returned ranges before updating buttons, highlights and
plain text in place. Closing the outline releases the rendered rows. Closing the page disposes the
pool. The ordinary preview and publication continue to use their existing Markdown processors.

The Node-only `@astrokjs/testing/examples` entry checks native Atka reports against a reviewed web
bundle. Each application supplies its accepted cases and exact input bytes. Only the case
identifiers, source lines and fingerprints are retained for rendering. Atka defines the baseline.
Promise's `atka-promise` host checks it and runs the web adapter. Only `atka-native/1` reports and
receipts qualify. Regenerate earlier receipts by running the reviewed examples again. The editor
recognizes only `atka-table` as an executable table marker.

## Semantic reader

The [story example](examples/story/README.md) consumes a single approved account or an explicitly
approved pair. The ferry example supplies the order, wording and directed links. The synthetic
withdrawal review supplies two clocks, findings and evidence gaps. Applications decide who can read
a view, what a finding means and whether an observation settles a question. A shared scope string
alone grants no access.

The experimental `@astrokjs/semantic` package defines `astrok-story/1`. Its root validates the
exchange and exposes a reader with an injected engine. Zod 4.6.7 matches the existing workspace pin
and supplies strict decoders and inferred types for the exchange. Its cost is confined to consumers
of the pilot. Use `decodeEdition` on unparsed JSON to reject repeated keys and check the original
size. Use `parseEdition` for materialized values.

The Node entry compiles the optional
[`x-astrok-story` version 1 extension](examples/story/README.md#author-and-review-a-view) on
approved OKF concepts. A concept can contain several claims. A typed link originates at its
enclosing claim and targets a stable claim ID within the approved edition. Ordinary OKF links still
connect documents. Bundle metadata never supplies claims. Each source refers to one heading and
hashes the exact section, including child headings and original line endings. Audience, cutoffs and
comparison permissions stay with the host. Applications can produce the same exchange directly.

The private Rust crate in [crates/astrok-semantic](crates/astrok-semantic/Cargo.toml) shares one
validator, comparison engine and bounded traversal between a native stdin command and optional
browser WebAssembly. Serde and serde_json decode strict records and preserve raw edition slices for
size checks. The ryu-js formatter keeps numeric JSON lengths consistent with JavaScript at the
edition byte limit. The browser feature adds wasm-bindgen for the byte exchange. The example loads
that binding in a dedicated worker only after the reader selects Explore. The Node adapter supplies
an explicit executable path. The static publication needs neither engine on the reader's machine.

The story profile `gamma34-eq21/1` applies only to selected semantic edges. Near requires equal
kinds. Succession runs between events. Containment allows event to event, event to thing and thing
to thing. Expression allows any kind to concept, plus event to event. An inverse query keeps the
original evidence and edge ID. Structural links and application predicates stay separate. The
existing OKF compiler, JSON graph and SQLite graph keep their contracts.

The optional Node SQLite entry uses the existing OKF WASM database for a disposable question index.
It adds no database to the portable model. A direct scan remains the default. Keep the approved
files for replay and rebuild derived indexes after any identity or content change.

The npm beta ships JavaScript and type declarations. Build the matching Rust engine from the source
tag if needed. The crate and demo remain unpublished. Both scenarios use synthetic inputs.
Independent host qualification is pending. The default sites and core package checks do not invoke
Cargo.
