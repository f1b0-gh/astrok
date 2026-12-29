# Astrok

Write a guide once. Astrok publishes it as an [Astro](https://astro.build/) page, the original
Markdown for readers to download, and a manifest entry that tells tools where to find both.

## What you get from one Markdown file

Save this as `knowledge/first-page.md` in a configured project.

```markdown
---
type: Guide
title: My first page
description: A short example of an Astrok document.
---

# My first page

This is the text visitors will read.
```

| Output            | URL                  | Contents                                    |
| ----------------- | -------------------- | ------------------------------------------- |
| Rendered page     | `/first-page/`       | The guide without YAML frontmatter          |
| Original Markdown | `/okf/first-page.md` | The source file, including its metadata     |
| Manifest entry    | `/okf/manifest.json` | The document ID, title, links and both URLs |

Starlight generates the page. In plain Astro, add the
[page route](knowledge/getting-started.md#use-it-in-your-astro-project). Both modes publish the
source and manifest. Start with **`@astrokjs/okf` and `@astrokjs/astro`**. The
[optional packages](#packages) add interactions, offline access and testing.

[**See the live demo →**](https://f1b0-gh.github.io/astrok/)

**Astrok 0.2.0-beta.3.** Pin the packages you use to the same exact version. See the
[tagged source](https://github.com/f1b0-gh/astrok/tree/v0.2.0-beta.3), [changes](CHANGELOG.md) and
[package integrity records](RELEASES.md).

Files follow the [Open Knowledge Format](https://okf.md/) (OKF). A concept needs a `type` field.
Astrok warns and skips untyped concepts. Reserved `index.md` and `log.md` files have their own
rules. Keep private material outside the bundle.

By default, Astrok skips documents marked `status: draft` and publishes common image formats. An
image can be public even if only a draft links to it. The integration checks Markdown links and
images plus raw HTML `<a href>` and `<img src>` against the published bundle. Declare exact app
paths such as `appRoutes: ['/editor/']` to keep strict checks on other links. Astrok trusts the
declared routes and does not fetch external URLs. See
[publication options](packages/okf/README.md#publication-options) for overrides and limits.

## Try it

Use Node 26. The two commands before `npm ci` update the tagged lockfile for the
[DOM](https://github.com/advisories/GHSA-42h4-gpjh-8xhf) and
[CSS selector](https://github.com/advisories/GHSA-67xj-gfww-g738) fixes. The main branch already
includes them.

```sh
git clone --branch v0.2.0-beta.3 https://github.com/f1b0-gh/astrok.git
cd astrok
npm pkg set overrides.svgo.css-select=7.0.0
npm update domutils postcss-selector-parser --package-lock-only --ignore-scripts
npm ci
npm run dev
```

The workspace and CI use Node 26. The published packages also support Node 24.

Open <http://127.0.0.1:4341/guide/> and follow **Try editing a private copy**. Replace the summary
with `# First` and open **Headings and code blocks**. Select **First** in the outline to highlight
the heading in the draft. Reloading discards this practice copy. The
[browser test](tests/astrok-browser.spec.mjs) also checks rapid edits and fenced code blocks.

Open <http://127.0.0.1:4341/workspace/> for the other interactive demos.

- `npm run dev:docs` opens the Starlight user guide.
- The development server runs only the frontend. `npm run build && npm run preview` includes the
  sample data and streaming service at <http://127.0.0.1:4338/workspace/>.

## Use it in your Astro project

Use Node 26 and a compatible Astro 7 project. Set the overrides at the project root so they apply to
the SVG optimizer and Markdown dependencies.

```sh
npm pkg set overrides.css-what=8.1.0 overrides.parse5=8.1.1 overrides.svgo.css-select=7.0.0
npm install --save-exact @astrokjs/astro@0.2.0-beta.3 @astrokjs/okf@0.2.0-beta.3 @astrojs/markdown-remark@7.4.0
```

For an existing lockfile, run `npm update domutils postcss-selector-parser` to refresh older
resolutions. Follow the
[installation guide](knowledge/getting-started.md#use-it-in-your-astro-project) for the Astro
configuration and required plain-page route.

## Reuse a guide inside an application

When a guide and the help beside a button give different instructions, which should a reader follow?
Astrok lets you write both in one Markdown file. Your [Astro](https://astro.build/) site can show
the whole guide, put one section next to a control and link both to the original source.

A page can stay static or use [Solid 2](https://www.solidjs.com/) for interaction. The
[section renderer](tests/application.test.mjs) selects a section by heading, includes its
subsections and resolves links from the source article. If a heading disappears, rendering that
section fails so you can fix the help before publishing.

Compare the [workspace guide](examples/workspace/knowledge/guide.md) with the
[practice editor](examples/workspace/src/pages/editor.astro). The guide page renders the full
article. The editor asks for the same article by its ID, `guide`, and calls
`guide.render({ excerpt: true })` for the introduction. Its editable summary starts from the
article’s description. Editing the practice copy leaves the published guide unchanged.

- Use [`compileKnowledge`](packages/okf/README.md#reviewed-knowledge-in-applications) to render a
  guide and contextual help from one article. Choose the article by version, locale and available
  features.
- Run replaceable reads in [workers](packages/worker/README.md), queue writes in the
  [runtime](packages/runtime/README.md) and choose which public content can be
  [saved offline](packages/pwa/README.md).
- [Verify an example](packages/testing/README.md#executable-documentation) against a real
  application with [Atka](https://github.com/f1b0-gh/atka). Astrok checks the report and returns a
  small receipt. A change to a reviewed input invalidates the result. The application decides how to
  present the evidence.

To check browser examples at build time, install the optional testing package.

```sh
npm install --save-dev --save-exact @astrokjs/testing@0.2.0-beta.3
```

## Optional interactions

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

| Package                                         | Use it to                                                    |
| ----------------------------------------------- | ------------------------------------------------------------ |
| [@astrokjs/astro][astro-pkg]                    | Astro integration and Solid 2 rendering                      |
| [@astrokjs/okf][okf-pkg]                        | Markdown bundles, sources and optional indexes               |
| [@astrokjs/runtime][runtime-pkg]                | Shared state, requests and streaming updates                 |
| [@astrokjs/theme][theme-pkg]                    | Shared styles, design tokens and logos                       |
| [@astrokjs/worker](packages/worker/README.md)   | Optional background computation and search                   |
| [@astrokjs/pwa](packages/pwa/README.md)         | Opt-in offline publication and service worker registration   |
| [@astrokjs/syntax](packages/syntax/README.md)   | Reviewed Rust source links and incremental Markdown outlines |
| [@astrokjs/testing](packages/testing/README.md) | Interaction tests, claim inventories and Atka web receipts   |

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
