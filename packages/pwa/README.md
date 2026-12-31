# @astrokjs/pwa

Publish a standalone application manifest and a scoped service worker from an Astrok static
deployment. Install alongside matching `@astrokjs/astro` and Astro. Place this integration after the
integration that writes the deployment inventory. Build icons and any extra public assets before
this step.

[Architecture](ARCHITECTURE.md)

```js
import { pwaIntegration } from '@astrokjs/pwa';

const offline = pwaIntegration((base) => ({
  namespace: 'handbook',
  name: 'Field handbook',
  shortName: 'Handbook',
  start: base + 'guide/',
  themeColor: '#f3eddf',
  backgroundColor: '#fffbf1',
  icons: [192, 512].map((size) => ({
    src: base + 'icon-' + size + '.png',
    type: 'image/png',
    sizes: size + 'x' + size,
  })),
  include: (file) => file.path.startsWith('guide/') || file.path.startsWith('_astro/'),
}));
```

Link `app.webmanifest` under the deployment base. On an explicit user action call
`saveOffline(import.meta.env.BASE_URL)` from `@astrokjs/pwa/browser`. It returns `saved` or
`waiting`. Close open clients to switch to a waiting update. Browser installation is a separate
choice. Use a secure origin or localhost. Set `manifestFile` and `workerFile` to customize filenames
and pass a custom worker filename to `saveOffline` too.

For non-Astro builds, call `writePwa(directory, options)` after `writeDeploymentManifest`. Use a
dedicated public output tree. Select only static paths safe for any reader. The manifest and icons
are always included. Launch and optional `offlinePage` routes must be selected HTML. An offline page
serves as fallback for the uncached base navigation. Use base-aware links. Keep the namespace and
service worker scope stable between releases.

The worker verifies SHA-256 digests before activating the cache. It bypasses API calls,
authorization headers, query strings, foreign origins, writes and unlisted paths. It never queues
commands or stores user data. The application owns local persistence and conflict handling. Keep
large runtime assets opt-in.
