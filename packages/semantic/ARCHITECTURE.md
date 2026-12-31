# @astrokjs/semantic architecture

Readers need to compare a story across approved revisions and follow a claim back to its evidence.
This package compiles story snapshots and exposes queries over them.

## How it works

The compiler turns the selected material into data for the comparison engine. Browser and native
entry points provide access to the resulting view. The consumer chooses which snapshots to compare.

## State and failure handling

The supplied snapshots determine what can be shown. A missing source limits the evidence available
for a claim. Approval remains with the publisher, outside the comparison engine.

## Source

- [src/compile.ts](src/compile.ts)
- [src/engine.ts](src/engine.ts)
- [src/browser.ts](src/browser.ts)
- [src/native.ts](src/native.ts)
- [package.json](package.json)
