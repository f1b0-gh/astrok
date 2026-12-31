# @astrokjs/runtime architecture

Several Solid components can display the same operation. The runtime keeps their state and
outstanding requests consistent when responses arrive out of order.

## How it works

Components dispatch commands and subscribe to state. Request handling tracks ownership of pending
work. Hypermedia handlers apply bounded patches supplied by the application.

## State and failure handling

A response can update a view only while it belongs to that request. The server owns durable writes.
A local cancellation does not prove that a write was rolled back. Only trusted application code may
supply hypermedia handlers.

## Source

- [src/request.ts](src/request.ts)
- [src/commands.ts](src/commands.ts)
- [src/hypermedia.ts](src/hypermedia.ts)
- [tests](tests)
- [package.json](package.json)
