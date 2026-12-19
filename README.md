# Astrok

**Build interactive Astro applications and documentation from the same Markdown.** Publish a guide,
show a section next to a control and give readers the original source for each explanation.

Built on [Astro](https://astro.build/), with optional [Solid 2](https://www.solidjs.com/)
interactions. Packages use the `@astrokjs` scope.

[**See the live demo →**](https://f1b0-gh.github.io/astrok/)

**Workspace version 0.1.0-beta.2.** See the [changes](CHANGELOG.md) and
[published versions and checksums](RELEASES.md). The installation example uses the verified
[0.1.0-beta.1 release](https://github.com/f1b0-gh/astrok/tree/v0.1.0-beta.1).

## Build an application with a verifiable guide

The [workspace editor](examples/workspace/knowledge/guide.md) shows how a draft, preview, outline
and searchable help can share one screen. Try opening the outline, inserting a heading and using the
updated outline to select it.

- Use [`compileKnowledge`](packages/okf/README.md#reviewed-knowledge-in-applications) to render a
  guide and contextual help from one article. Choose the article by version, locale and available
  features.
- Run replaceable reads in [workers](packages/worker/README.md), queue writes in the
  [runtime](packages/runtime/README.md) and choose which public content can be
  [saved offline](packages/pwa/README.md).
- [Verify an example](packages/testing/README.md#executable-documentation) against a real
  application with lo-spec. Astrok checks the report and publishes a small receipt. A change to a
  reviewed input invalidates the result. The application decides how to present the evidence.

These features are in the beta.2 workspace. Use the [local packaging instructions](BUILDING.md) to
try all eight packages together.

## What you get from one Markdown file

Given `knowledge/first-page.md`:

```markdown
---
type: Guide
title: My first page
description: A short example of an Astrok document.
---

# My first page

This is the text visitors will read. [Back to the start](index.md)
```

the build publishes:

| Output                          | URL                       | For                                        |
| ------------------------------- | ------------------------- | ------------------------------------------ |
| Rendered page¹                  | `/first-page/`            | People                                     |
| Original Markdown               | `/okf/first-page.md`      | Agents, downloads, citations               |
| Manifest entry                  | `/okf/manifest.json`      | Agents: IDs, titles, metadata, links, URLs |
| Assistant guide (graph enabled) | `/llms.txt`               | Navigation and citation guidance           |
| Graph (opt-in)                  | `/graph/graph.json`       | Page relationships                         |
| SQLite index (opt-in)           | `/graph/knowledge.sqlite` | Relationship queries                       |

¹ Rendered pages require Starlight or your own Astro route, such as the plain-mode route in the
[installation guide](knowledge/getting-started.md). Sources and the manifest are published in both
modes.

Broken internal links and missing headings **fail the build** by default. Set `strictLinks: false`
to log warnings instead. External URLs are not fetched.

Files follow the [Open Knowledge Format](https://okf.md/) (OKF). **A concept file needs a `type`
field;** other files without one are skipped with a warning. Reserved `index.md` and `log.md` files
have their own rules. Frontmatter stays in the source and is hidden on rendered pages.

## Try it

You need Node 24.

```sh
git clone https://github.com/f1b0-gh/astrok.git
cd astrok
npm ci
npm run dev
```

Open <http://127.0.0.1:4341/workspace/> for guides and interactive demos.

- `npm run dev:docs` opens the Starlight user guide.
- `npm run build && npm run preview` includes the sample data and streaming service at
  <http://127.0.0.1:4338/workspace/>.

## Use it in your Astro project

With Node 24 and a compatible Astro 7 project:

```sh
npm install @astrokjs/astro@0.1.0-beta.1 @astrokjs/okf@0.1.0-beta.1 @astrojs/markdown-remark@7.3.9
```

Follow the [installation guide](knowledge/getting-started.md#use-it-in-your-astro-project) for the
Astro configuration and required plain-page route.

### Optional interactions

Add `solidIntegration()` from `@astrokjs/astro/solid` to use Solid 2 components. See the
[Solid setup instructions](packages/astro/README.md#native-solid-2).

```astro
---
import Counter from '../components/Counter';
---

<Counter name="visits" /> <!-- HTML only, no JavaScript -->
<Counter name="visits" client:load /> <!-- interactive in the browser -->
```

Components without a `client:` directive render to HTML and ship no JavaScript.

## Point an assistant at your docs

With the default configuration (graph disabled), start from the manifest:

```text
Read https://example.com/docs/okf/manifest.json to find the relevant
Markdown sources. Cite the pages you used. Say when the sources
don't answer the question.
My question: how do I add a page?
```

With `graph: true`, start from the generated navigation and query guide:

```text
Read https://example.com/docs/llms.txt for navigation and query guidance.
Use the linked manifest to find the relevant Markdown sources. Cite the
pages you used. Say when the sources don't answer the question.
My question: how do I add a page?
```

Both examples include a `/docs/` deployment base; use your site's actual base in every URL. More in
[Using these docs with AI](knowledge/using-with-ai.md).

## Packages

| Package                                         | Use it to                                                     |
| ----------------------------------------------- | ------------------------------------------------------------- |
| [@astrokjs/astro][astro-pkg]                    | Astro integration and Solid 2 rendering                       |
| [@astrokjs/okf][okf-pkg]                        | Markdown bundles, sources and optional indexes                |
| [@astrokjs/runtime][runtime-pkg]                | Shared state, requests and streaming updates                  |
| [@astrokjs/theme][theme-pkg]                    | Shared styles, design tokens and logos                        |
| [@astrokjs/worker](packages/worker/README.md)   | Optional background computation and search                    |
| [@astrokjs/pwa](packages/pwa/README.md)         | Opt-in offline publication and service worker registration    |
| [@astrokjs/syntax](packages/syntax/README.md)   | Reviewed Rust source links and incremental Markdown outlines  |
| [@astrokjs/testing](packages/testing/README.md) | Interaction tests, claim inventories and lo-spec web receipts |

[astro-pkg]: packages/astro/README.md
[okf-pkg]: packages/okf/README.md
[runtime-pkg]: packages/runtime/README.md
[theme-pkg]: packages/theme/README.md

Optional [hypermedia bindings](packages/runtime/README.md) name registered JavaScript handlers;
`data-bind` names a state path. No CSP `unsafe-eval` is needed. HTML fragments must be trusted
application code, never user content.

## Learn more

- [Getting started](knowledge/getting-started.md)
- [Write a page](knowledge/writing-content.md)
- [Render Solid components](knowledge/solid-rendering.md)
- [Architecture](ARCHITECTURE.md)
- [Build and test](BUILDING.md): the full check suite (`npm run verify`)
- [Changelog](CHANGELOG.md) and [release process](RELEASING.md)
- [Contributing](CONTRIBUTING.md) and [security reporting](SECURITY.md)

## License

[MIT](LICENSE-MIT) or [Apache-2.0](LICENSE-APACHE), at your option. `@astrokjs/runtime`,
`@astrokjs/worker` and `@astrokjs/testing` are [MIT](packages/runtime/LICENSE) only.
