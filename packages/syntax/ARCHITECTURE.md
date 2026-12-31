# @astrokjs/syntax architecture

A source link in a document should keep pointing to the function the author reviewed. The locator resolves a Rust function against a supplied revision.

## How it works

The Node API receives source text and explicit file and module mappings. It locates a declaration within that snapshot. Markdown helpers turn the result into a link for the page.

## State and failure handling

The caller controls the snapshot, repository and files eligible for publication. An ambiguous declaration or missing mapping must be resolved at the source. Looking up the current branch could silently change the target.

## Source

- [src/index.ts](src/index.ts)
- [src/markdown.ts](src/markdown.ts)
- [package.json](package.json)
