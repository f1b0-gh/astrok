# @astrokjs/pwa architecture

An Astro site can be installed and opened under a path prefix. This package generates its manifest
and registers a service worker with the matching scope.

## How it works

Build code assembles the manifest and worker resources. The browser entry point starts registration.
The worker handles the fetch and cache lifecycle for its scope.

## State and failure handling

The browser owns the registration and local cache. An installation or network failure can leave
content unavailable offline. The site must still serve its pages directly and keep sensitive
responses outside the cache.

## Source

- [src/index.ts](src/index.ts)
- [src/browser.ts](src/browser.ts)
- [service-worker.js](service-worker.js)
- [package.json](package.json)
