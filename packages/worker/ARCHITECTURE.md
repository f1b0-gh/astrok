# @astrokjs/worker architecture

Expensive reads can block the page. A dedicated worker runs replaceable tasks while the application keeps control of writes and credentials.

## How it works

Both ends select a named task in trusted code. The request travels as JSON. The task describes how to validate the input and result before the caller uses them.

## State and failure handling

The application owns the current request and may discard a stale result. Invalid payloads or worker failures must leave the authoritative state intact. Retrying is appropriate for a replaceable read.

## Source

- [src/index.ts](src/index.ts)
- [src/knowledge.ts](src/knowledge.ts)
- [tests](tests)
- [package.json](package.json)
