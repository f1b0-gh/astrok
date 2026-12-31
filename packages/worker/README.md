# @astrokjs/worker

Use a dedicated worker for a replaceable read or computation. Keep writes, authorization, DOM
updates and offline caching separate. Importing the package starts no threads.

[Architecture](ARCHITECTURE.md)

Define a shared task with a stable name and two JSON type guards. In a dedicated module worker
install one handler.

```ts
import { taskHandler } from '@astrokjs/worker';
import { preview } from './preview';
const handle = taskHandler(preview, (text) => text.trim());
self.onmessage = async ({ data }) => self.postMessage(await handle(data));
```

On the application side, pass a factory to let your bundler own the URL.

```ts
import { createWorkerPool } from '@astrokjs/worker';
import { preview } from './preview';
const pool = createWorkerPool(preview, {
  spawn: () => new Worker(new URL('./preview.worker.ts', import.meta.url), { type: 'module' }),
});
const output = await pool.request('First draft', { revision: 1 });
pool.dispose();
```

Each pool defaults to one worker and one revision stream. Pass a stable object as `scope` for each
independent document. Use strictly increasing nonnegative safe integers for revisions, including
retries. Submitting a newer revision invalidates the older one even if the newer request exceeds the
budget. Pass an AbortSignal for cancellation and guard the final DOM update against edits made after
resolution. Abort and dispose when the owner leaves. A cancelled running task terminates its worker.
No task is resubmitted automatically.

`capacity` counts waiting and executing jobs (default 8). `maxBytes` bounds queued and running JSON
input bytes together and each received JSON result (default 4 MiB). This bounds wire payloads, not
the browser heap. `timeoutMs` runs from dispatch (10 seconds). `idleMs` defaults to 15 seconds.
Interactive jobs precede waiting background jobs. Use separate pools for latency-sensitive editing
and large jobs. Keep concurrency at one on constrained devices and submit background work in small
batches. Use `pool.pauseBackground(true)` while hidden or typing. Passing `false` resumes waiting
jobs.

The optional `/knowledge` entry needs the matching OKF peer. `bindIndexSearch` accepts a loader for
reviewed public JSON text. It uses the canonical OKF matcher locally up to 32,768 code units and
dispatches larger inputs to `knowledgeHandler()` on demand. A worker failure resets the view to
ordinary approved links. The threshold is configurable. The `/spec` entry inspects marked simple
pipe tables for editing hints, including duplicate case IDs and malformed JSON values. Only the
native verifier may run bindings or certify a case.

See the [workspace editor](../../examples/workspace/src/client/editor.ts) for lifecycle and plain
text fallback, and [Build and test](../../BUILDING.md) for measurements.

The optional `/links` entry maintains directed neighbors for a public preview. Supply one
replacement target list per changed document, or omit the list to delete it. References to missing
documents remain hidden until the target returns. Rebuild from a complete snapshot when the worker
restarts. Keep the canonical OKF compiler responsible for edge provenance, semantic relations and
evidence.
