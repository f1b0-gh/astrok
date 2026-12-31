# @astrokjs/testing

Applications need to demonstrate how actions affect durable state. These helpers compare observed
effects with expected revisions and link checks to reviewed article properties.

[Architecture](ARCHITECTURE.md)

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

## Executable documentation

Generate an `atka-native/1` web report with Promise's `atka-promise` host. The Node entry
`@astrokjs/testing/examples` rejects other profiles and treats their receipts as stale. Rerun
verification to replace a stale receipt.

Compare the exact OKF 0.3 document bytes and review the lock after a source edit. This initial
profile covers a web-only bundle with no domain contract. Use ASCII JSON keys, safe integer numbers,
exact Markdown strings and reviewed implementation bytes. Include any external application inputs in
a fingerprint file declared in the binding. Keep paths and execution under application control.

```js
import { reviewWebExamples } from '@astrokjs/testing/examples';

const review = reviewWebExamples({ lock, documents, declarations, files, cases });
const receipt = review.accept(report);
const checked = review.current(receipt);
```

`documents` and `files` map logical bundle filenames to contents. `declarations` is the parsed
bindings file. Each case supplies its ID, one-based source line, source filename, binding, input and
expected value as described in [WebReview](examples.d.mts). The case list must cover the accepted
lock exactly. Use the native CLI to review baseline changes and verify the bundle. Call `accept`
only after a successful run. It rejects missing, duplicate, failed or mismatched observations. Store
just the returned receipt in version control. Rebuild the review from current files and call
`current` at publication time. A mismatch or an exception means the page must withhold checked
status. CI should repeat the executable checks. The receipt is unsigned.
