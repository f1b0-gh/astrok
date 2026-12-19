# @astrokjs/testing

Install as a development dependency. Call the assertion functions from tests using application-owned
observations. `preserved` compares the draft or selection, revision, optional preview and write
count. `restored` checks dialog focus. `approvedHits` checks reviewed URLs against the deployment
base. `identicalRetry` compares every byte, so include request IDs and revisions in the encoding.
`singleEffect` checks one durable effect and one revision advance. Observe the authoritative fixture
independently. `revoked` checks both visible access and the result of a subsequent host write.

`inventory(articles, registry, implementation, observations)` is an offline join. Supply source
revisions and reviewed metadata (`properties` and optional `verification` arrays) alongside each
article path. The registry maps property IDs to check records specifying test, revision, tool,
toolVersion, kind and scope. Only reviewed registrations can be selected. Pass trusted observations
with the same fields, property, article, implementation, sourceRevision and result. Changes to
implementation, source, check revision, tool version or scope make an old result stale. Current
failures take precedence. Browser, generated, replay and proof records remain distinct. Review
summaries before publishing and keep traces private.

The Node-only `/campaign` entry starts an application-provided loopback fixture, runs Bombadil
against an explicit specification and retains an isolated trace and run details. It expects the CLI
from the development dependency on PATH. Use a new disposable data store on every run and keep the
output directory outside public files. See [Build and test](../../BUILDING.md) for commands.
