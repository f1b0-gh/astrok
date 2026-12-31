# @astrokjs/okf architecture

An OKF collection can feed several sites and tools. This library reads the collection once and
exposes documents, links and optional graph views with their source paths.

## How it works

The bundle reader gathers files and metadata. The document parser separates metadata from Markdown.
The link resolver maps references to page URLs before the site builder writes pages.

## State and failure handling

Markdown and bundle metadata remain authoritative. Generated files and graph entries can be rebuilt.
A link needs an addressable target. Callers must inspect diagnostics when a reference cannot be
resolved.

## Source

- [src/okf/bundle.mjs](src/okf/bundle.mjs)
- [src/okf/document.mjs](src/okf/document.mjs)
- [src/okf/links.mjs](src/okf/links.mjs)
- [src/site](src/site)
- [package.json](package.json)
