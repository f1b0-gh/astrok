# @astrokjs/testing architecture

Applications need to demonstrate how actions affect durable state. These helpers compare observed
effects with expected revisions and link checks to reviewed article properties.

## How it works

A test supplies observations from the host and the visible application. Assertions compare the two.
The inventory joins article properties with registered checks, tool versions and observations.

## State and failure handling

The application fixture owns the durable state. Assertions cannot infer it from a button or a
success message. Unregistered observations cannot establish coverage of a reviewed property.

## Source

- [src/index.ts](src/index.ts)
- [campaign.mjs](campaign.mjs)
- [tests](tests)
- [package.json](package.json)
