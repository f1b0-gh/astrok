# @astrokjs/astro

Supports Astro `^7.4.13` and, when enabled, Starlight `^0.43.1`. The workspace pins exact versions
for reproducible tests; consumers can install compatible updates within these peer ranges.

`okfIntegration(options?)` publishes canonical OKF sources, a metadata manifest and optional graph
artifacts during Astro setup and source edits. Configuration uses Zod 4.6.7 to report invalid paths,
flags and unknown options before generation. This server/build dependency does not enter browser
bundles. OKF document metadata is separately opaque and never stripped by the configuration schema.

```js
import { okfIntegration } from '@astrokjs/astro';
export default {
  base: '/portal/',
  integrations: [
    okfIntegration({
      root: './knowledge',
      publicDir: './.generated/public',
      presentation: 'plain',
      graph: true,
      sqlite: false,
    }),
  ],
};
```

Paths resolve against Astro's project root. `docsDir` defaults to `src/content/docs`; the default
presentation is `starlight` for compatibility. Plain Astro consumes `loadSite` from
`@astrokjs/okf/site` in application routes and has no Starlight import or layout dependency. The
optional `./starlight` export makes the existing presentation choice explicit; consumers
install/configure Starlight themselves. `base` defaults to Astro's configured base; an explicit
integration base also updates Astro's route prefix.

Source generation only owns fresh/empty or previously marked directories. `publicDir/okf` and
`publicDir/graph` must be dedicated generated projections; `llms.txt` belongs to the graph
publication. Other public assets remain caller owned. Preserve `.astrok-owned.json` between
generations. The public package does not claim arbitrary populated directories; legacy unmarked
output must be rebuilt in fresh generated directories. Ownership markers stay in generated source
directories for repeat builds; the integration removes its marker copies from the resolved client
build output before deployment.

`graph` defaults to false. Set `graph: true` for JSON publication. SQLite is also opt-in: set
`sqlite: true` or `OKF_SQLITE=1` with graph enabled; an explicit `sqlite: false` overrides the
environment. Setting `graph: false` skips graph publication. Explicitly choose fresh output paths
when changing publication policy; no broad caller-directory cleanup occurs.

By default `strictLinks` checks Markdown links and images against published targets and headings. A
missing target, bad fragment, invalid encoding or path outside the bundle stops the build.

In this checkout (unreleased), checks also cover raw HTML `<a href>` and `<img src>`. Add
`appRoutes: ['/editor/']` to let Markdown link to that exact Astro path before the deployment base
is applied. Your app verifies that the page and its fragments exist. Publication skips
`status: draft` and allows common image extensions by default. Use `includeDrafts: true` for a
preview and `includeAsset: (path) => path.endsWith('.png')` to publish only PNG assets. Use the same
settings in any plain Astro route. The published 0.2.0-beta.2 still copies drafts and non-hidden
assets.

Existing generated output is retained. Set `strictLinks: false` for warning-only link checks. Other
metadata warnings remain advisory; external URLs are not fetched. During development, invalid source
edits show an error overlay; fixing the links regenerates output and reloads the page, including
when restoring the previous valid source.

## Native Solid 2

Install the optional runtime and compiler dependencies in your Astro project:

```sh
npm install solid-js@2.0.5 @solidjs/web@2.0.5
npm install --save-dev @solidjs/compiler@2.0.4 @solidjs/vite-plugin@3.0.1
```

Add the integration alongside any existing integrations:

```js
import { defineConfig } from 'astro/config';
import { solidIntegration } from '@astrokjs/astro/solid';

export default defineConfig({ integrations: [solidIntegration()] });
```

Import a `.tsx` component in an Astro page and use it normally:

```astro
---
import Counter from '../components/Counter';
---

<Counter name="visits" initial={0} client:load />
```

Without a client directive, the result is HTML only. `client:load`, `client:idle`, `client:visible`
and `client:media` hydrate that HTML. Use `client:only="@astrokjs/solid"` for browser-only
rendering. Default and named Astro slots are passed as component props (`children` for the default
slot).

These dependencies are already installed in this workspace. The OKF integration alone does not load
them. Package peer ranges accept compatible Solid 2 releases.

Astro owns both build graphs; no separate client build is needed for these components. The native
Solid compiler handles JSX for the project. Use Astro layouts for page metadata. Async Solid
rendering is buffered until settled; this renderer does not implement a streaming HTTP adapter or
server-function RPC. Deployment still uses an Astro adapter chosen by the application.

## Application publication

Pass a `policy` callback to `okfIntegration` to validate all candidate sources before any
publication. Set `search: true` to publish a compact browser index. Both use the contracts in
[@astrokjs/okf](../okf/README.md).

Set `deployment: true` on a static build to write `astrok-deployment.json` in the final client
directory. Use a dedicated public output tree. Keep secrets and unpublished material outside it.
Paths are relative to that tree. Each file records URL aliases with the site base, MIME type, byte
length, SHA-256 digest in hex, inline CSP script hashes and any gzip or Brotli variants. Hidden
paths, symlinks, source maps, unknown file types and the host API are excluded.

The Node entry point `@astrokjs/astro/deployment` exports `loadDeployment(directory)` to check and
load the listed identity responses. Trust the manifest as build metadata. Select routes by exact URL
path and reject unlisted routes. Quote each script hash in a host-defined CSP. If compression runs
after Astro, call `writeDeploymentManifest(directory, base)` again after compression.
