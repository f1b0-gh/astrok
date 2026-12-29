---
type: Guide
title: Write a page
description: Add a canonical Markdown page and find its rendered and raw versions.
---

# Write a page

Each example has its own `knowledge/` directory. A Markdown file there becomes a page, a raw source
download and an entry in the agent manifest.

## Add a document

For the Starlight example, create `knowledge/first-page.md`:

```markdown
---
type: Guide
title: My first page
description: A short example of an Astrok document.
---

# My first page

This is the text visitors will read.

[Back to the start](getting-started.md)
```

Add a link to it in `knowledge/index.md`, then run `npm run dev:docs`. Open `/first-page/` on the
local site. **View Markdown** shows the original file; the rendered page shows its body without the
YAML metadata.

The file path gives the document its ID: `first-page.md` becomes `first-page`. Keeping the path
stable keeps existing links useful. Use relative Markdown links between documents, including a
heading fragment when needed.

## Choose what to publish

The published 0.2.0-beta.2 includes drafts and non-hidden assets in the raw export. Keep private
files outside `knowledge/`. Review source metadata too, since every reader can download it.

In the development checkout (unreleased), Astrok excludes documents marked `status: draft` by
default. This is an Astrok publishing choice. Use `includeDrafts: true` for a preview. The default
asset list includes AVIF, GIF, JPEG, JPG, PNG, SVG and WebP, regardless of which pages use them. To
replace the list, pass a function such as `includeAsset: (path) => path.endsWith('.png')`.

For a link like `[Editor](/editor/)`, set `appRoutes: ['/editor/']` on `okfIntegration` and on the
site helper used by your page route. The path must match exactly before the deployment prefix. Your
app is responsible for that route and its headings. Astro builds check other Markdown links and
images against published files and headings by default. The development checkout also checks raw
HTML `<a href>` and `<img src>`. It does not check other HTML attributes or sanitize HTML.

## Find the same content as an agent

`/okf/manifest.json` lists document IDs, metadata, rendered URLs and source URLs. Follow those URLs:
they include the site's deployment prefix. In the workspace example, use the **Agent manifest** link
below each documentation page.

Both example bundles declare OKF 0.3 and preserve extra metadata. Both enable JSON graph exports and
leave SQLite disabled by default.

Run `npm run validate:okf` to check all maintained bundles with strict links. In the development
checkout, run
`node scripts/validate-okf.mjs examples/workspace/knowledge --strict --app-route /editor/` to check
only the workspace.

For optional provenance and review metadata, consult the [OKF specification](https://okf.md/spec/).
These fields are preserved in the published Markdown and manifest.
