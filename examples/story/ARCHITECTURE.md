# Story reader architecture

The pilot lets reviewers compare independently supplied story snapshots with synthetic evidence.

## How it works

The Astro app reads the fixture data and renders the story. Client code supports interactive
inspection and comparison. Tests exercise the example from the reader’s perspective.

## State and failure handling

The fixtures define what the example can show. Their contents are synthetic. A missing reference
calls for correcting the fixture or its link before drawing conclusions.

## Source

- [fixtures](fixtures)
- [src](src)
- [tests](tests)
- [package.json](package.json)
