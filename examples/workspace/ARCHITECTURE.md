# Astrok workspace example architecture

The workspace demonstrates how authors can maintain a knowledge tree and preview the resulting site.

## How it works

The development entry point runs the example with the Astro configuration. Generation uses the
documents in the knowledge directory. The components in the source tree render the result.

## State and failure handling

Edit the Markdown source to correct an unresolved link or a missing page. Generated output can be
replaced during the next build. Fixture state belongs to this example.

## Source

- [knowledge](knowledge)
- [dev.mjs](dev.mjs)
- [astro.config.mjs](astro.config.mjs)
- [src](src)
- [package.json](package.json)
