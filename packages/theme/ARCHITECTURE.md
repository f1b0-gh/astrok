# @astrokjs/theme architecture

Examples and consumers need the same visual tokens and marks. This package turns the shared design source into portable CSS, JSON and SVG assets.

## How it works

The build script reads the token definitions, resolves references into CSS custom properties and copies assets to the distribution directory. Package exports select the files applications import.

## State and failure handling

The design resources belong to the source repository. Rebuild the distribution when they change. Missing inputs fail the build. Consumers use the packaged files without reading a neighboring checkout.

## Source

- [scripts/build.mjs](scripts/build.mjs)
- [../../resources/astrok-design-system/tokens.json](../../resources/astrok-design-system/tokens.json)
- [package.json](package.json)
