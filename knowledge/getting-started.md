---
type: Guide
title: Getting started
description: Run the examples or install Astrok in your own Astro project.
---

# Getting started

Astrok combines static Astro pages, optional Solid interactions and Markdown sources that an agent
can read directly. Try the included examples or install the npm beta in an existing Astro project.

The [0.2.0-beta.3 source tag](https://github.com/f1b0-gh/astrok/tree/v0.2.0-beta.3) contains the
matching examples. The npm version record for each package includes its tarball URL and SHA-512
integrity. [Astro integration](https://registry.npmjs.org/@astrokjs/astro/0.2.0-beta.3) ·
[OKF compiler](https://registry.npmjs.org/@astrokjs/okf/0.2.0-beta.3)

## Run the workspace

Use Node 26 to run the example. The published packages also support Node 24. The tag predates the
fixes for DOM traversal and CSS selector parsing. The commands below update its lockfile before
installing. On the main branch, start with `npm ci`.

```sh
git clone --branch v0.2.0-beta.3 https://github.com/f1b0-gh/astrok.git
cd astrok
npm pkg set overrides.svgo.css-select=7.0.0
npm update domutils postcss-selector-parser --package-lock-only --ignore-scripts
npm ci
npm run dev
```

Open `http://127.0.0.1:4341/workspace/`. This starts the frontend development server. To try the
sample rows and streaming updates, use the bundled service:

```sh
npm run build
npm run preview
```

Then open `http://127.0.0.1:4338/workspace/`. The two panels have separate state; their data is
synthetic and disappears when the page is restarted.

## Run the documentation example

```sh
npm run dev:docs
```

Open the address printed by Astro. This example uses Starlight and reads the root `knowledge/`
directory. The workspace example reads `examples/workspace/knowledge/` instead. Changes belong in
those source files, not in the generated pages.

## Use it in your Astro project

Use Node 26. Set the overrides at the root of your npm project. SVGO 4.1.0 requests `css-select` 6,
which depends on `domutils` 3. The SVGO override selects `css-select` 7 so npm can install a
[patched domutils](https://github.com/advisories/GHSA-42h4-gpjh-8xhf).

```sh
npm pkg set overrides.css-what=8.1.0 overrides.parse5=8.1.1 overrides.svgo.css-select=7.0.0
npm install --save-exact astro@7.4.13 @astrojs/markdown-remark@7.4.0 \
  @astrokjs/astro@0.2.0-beta.3 @astrokjs/okf@0.2.0-beta.3
```

If you already have a lockfile, run `npm update domutils postcss-selector-parser`. Check the result
with `npm ls css-what parse5 css-select domutils postcss-selector-parser`. The example uses
`css-what` 8.1.0 and `parse5` 8.1.1. SVGO uses `css-select` 7 with `domutils` 4.1.2. If your project
includes `postcss-selector-parser` 7, use
[7.1.8 or later](https://github.com/advisories/GHSA-67xj-gfww-g738).

The `next` tag tracks the current beta. Astrok accepts compatible Astro `^7.4.13` updates. The setup
below uses plain Astro. For Starlight, install `@astrojs/starlight@0.43.3` and use the
[Astro config](https://github.com/f1b0-gh/astrok/blob/v0.2.0-beta.3/astro.config.mjs) and
[collection config](https://github.com/f1b0-gh/astrok/blob/v0.2.0-beta.3/src/content.config.ts) as
references.

Create `knowledge/first-page.md`:

```markdown
---
type: Guide
title: My first page
description: A short example of an Astrok document.
---

# My first page

This is the text visitors will read. [Back to the start](index.md)
```

Add the integration to `astro.config.mjs`:

```js
import { defineConfig } from 'astro/config';
import { okfIntegration } from '@astrokjs/astro';

export default defineConfig({
  integrations: [
    okfIntegration({
      root: './knowledge',
      presentation: 'plain',
    }),
  ],
});
```

Graph output is off by default; enable it with `graph: true`. Generated sources go in `public/okf/`.
Add `/public/okf/` to your project's `.gitignore` (and `/public/graph/` plus `/public/llms.txt` if
you enable the graph). Alternatively, set `publicDir: './.generated/public'` and ignore
`/.generated/`; this changes Astro's public directory too, so keep any other public assets there.

Plain mode needs a page route. Create `src/pages/[...slug].astro`:

```astro
---
import type { GetStaticPaths } from 'astro';
import { loadSite, normalizeBase } from '@astrokjs/okf/site';
import { createMarkdownProcessor } from '@astrojs/markdown-remark';
export const getStaticPaths = (async () => {
  const base = normalizeBase(import.meta.env.BASE_URL);
  const { documents } = await loadSite({ root: 'knowledge', base });
  const markdown = await createMarkdownProcessor();
  return Promise.all(
    documents.map(async (doc) => ({
      params: {
        slug: decodeURIComponent(doc.url.slice(base.length).replace(/\/$/, '')) || undefined,
      },
      props: { title: doc.title, html: (await markdown.render(doc.body)).code },
    })),
  );
}) satisfies GetStaticPaths;
const { title, html } = Astro.props;
---

<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>{title}</title>
  </head>
  <body>
    <main set:html={html} />
  </body>
</html>
```

This renders `knowledge/first-page.md` at `/first-page/`, with frontmatter removed and Markdown
links resolved. Use the same `root`, `includeDrafts`, `includeAsset` and `appRoutes` options in the
integration and page route. See [Choose what to publish](writing-content.md#choose-what-to-publish)
for the defaults. An existing `src/pages/index.astro` takes precedence over the bundle's home page;
remove it if the bundle should supply `/`. The earlier example also links to `index.md`, so create
`knowledge/index.md` with `# Home` and a list item `- [First page](first-page.md)` before building.

Astrok writes only to generated folders it owns and refuses to overwrite anything else. The
[workspace example](https://github.com/f1b0-gh/astrok/tree/v0.2.0-beta.3/examples/workspace) adds a
layout and links to the original Markdown.

## Add help to an interactive application

You can use a single article for a guide and a help panel. The
[knowledge compiler](https://github.com/f1b0-gh/astrok/tree/v0.2.0-beta.3/packages/okf) renders the
full article with `await article.render()`. Pass a section ID to reuse the explanation beside a
control, for example `await article.render({ section: 'saving', heading: false })`. Publish only
material that every visitor may read. The original source is downloadable.

### Check an example before showing a result

Suppose the help panel says that retrying a save after a lost reply records one revision. Give the
example a stable ID and record the expected revision in the article. Run a trusted Atka binding in a
fresh browser session. Give the binding only the inputs. Read the actual revision from the
application and let Atka compare it with the expectation.

Use `atka-table` for executable table fences. Run the reviewed examples again after migrating. The
checker accepts only `atka-native/1` reports and receipts. Keep the report and browser traces
private.

Install the optional report checker alongside your build dependencies.

```sh
npm install --save-dev --save-exact @astrokjs/testing@0.2.0-beta.3
```

Use the [Testing package](https://github.com/f1b0-gh/astrok/tree/v0.2.0-beta.3/packages/testing) on
the build machine. Its `@astrokjs/testing/examples` entry checks the native web report against the
reviewed baseline, Markdown, binding and implementation inputs. Save the returned receipt and keep
traces private. Recheck the receipt on every build. When a file changes or a case goes missing,
withhold the result until the example passes again. A successful example covers only the tested
inputs and target.

Next, [write a page](writing-content.md) or [try an AI assistant](using-with-ai.md).
