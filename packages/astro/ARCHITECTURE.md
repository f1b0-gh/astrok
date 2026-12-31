# @astrokjs/astro architecture

Sites need a repeatable way to turn an OKF knowledge tree into Astro routes and add interactive
Solid components. This integration configures those steps during the Astro build.

## How it works

The integration reads publication settings, calls the OKF site generator and registers the
renderers. Solid has separate server and client entry points. Starlight integration is optional.

## State and failure handling

Authors own the source documents. Generated pages are disposable. The generator checks output
ownership and separation from the source before writing so that an invalid destination cannot
replace the knowledge tree.

## Source

- [src/index.ts](src/index.ts)
- [src/solid-server.ts](src/solid-server.ts)
- [src/solid-client.ts](src/solid-client.ts)
- [src/starlight.ts](src/starlight.ts)
- [package.json](package.json)
