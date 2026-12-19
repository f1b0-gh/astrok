/** A task is selected by trusted code on both sides. Wire payloads are JSON. */
export interface Task<Input, Output> {
  name: string;
  input: (value: unknown) => value is Input;
  output: (value: unknown) => value is Output;
}
export interface RequestOptions {
  revision: number;
  /** A stream of revisions, e.g. one document. Defaults to this pool's own stream. */
  scope?: object;
  priority?: 'interactive' | 'background';
  signal?: AbortSignal;
}
export interface PoolOptions {
  spawn(): Worker;
  concurrency?: number;
  capacity?: number;
  maxBytes?: number;
  timeoutMs?: number;
  idleMs?: number;
}
export class TaskError extends Error {
  constructor(
    readonly code:
      'stale' | 'cancelled' | 'disposed' | 'invalid' | 'capacity' | 'timeout' | 'worker' | 'task',
  ) {
    super('Worker request failed (' + code + ')');
  }
}
interface Envelope {
  task: string;
  id: number;
  revision: number;
  priority: 'interactive' | 'background';
  body: string;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object';
const natural = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
function valid(v: unknown, task: string): v is Envelope {
  return (
    record(v) &&
    v.task === task &&
    natural(v.id) &&
    natural(v.revision) &&
    (v.priority === 'interactive' || v.priority === 'background') &&
    typeof v.body === 'string'
  );
}
function decode<T>(body: string, check: (value: unknown) => value is T): T {
  const value: unknown = JSON.parse(body);
  if (!check(value)) throw new TaskError('invalid');
  return value;
}

/** Install one capability per dedicated worker. Never import code named by a message. */
export function taskHandler<I, O>(task: Task<I, O>, run: (input: I) => O | Promise<O>) {
  return async (data: unknown) => {
    if (!valid(data, task.name)) throw new TaskError('invalid');
    const { id, revision, priority } = data;
    const header = { task: task.name, id, revision, priority };
    try {
      const result = await run(decode(data.body, task.input));
      if (!task.output(result)) throw new TaskError('invalid');
      return { ...header, ok: true, body: JSON.stringify(result) };
    } catch {
      return { ...header, ok: false, body: '' };
    }
  };
}

interface Job {
  request: Envelope;
  bytes: number;
  finish(error?: TaskError, body?: string): void;
}
interface Slot {
  worker: Worker;
  job?: Job;
  timer?: ReturnType<typeof setTimeout>;
}
export function createWorkerPool<I, O>(task: Task<I, O>, options: PoolOptions) {
  const {
    concurrency = 1,
    capacity = 8,
    maxBytes = 4 * 1024 * 1024,
    timeoutMs = 10000,
    idleMs = 15000,
  } = options;
  if (
    ![concurrency, capacity, maxBytes, timeoutMs].every((n) => natural(n) && n > 0) ||
    !natural(idleMs) ||
    timeoutMs > 2147483647 ||
    idleMs > 2147483647 ||
    !task.name
  )
    throw new RangeError('Invalid worker limits');
  const slots = new Set<Slot>();
  const pending = new Set<Job>();
  const queue: Job[] = [];
  const primary = {};
  const streams = new WeakMap<object, { revision: number; job?: Job }>();
  let backgroundPaused = false;
  let total = 0,
    next = 0,
    disposed = false,
    scheduled = false;
  const encoder = new TextEncoder();

  function retire(slot: Slot) {
    clearTimeout(slot.timer);
    slots.delete(slot);
    slot.worker.onmessage = slot.worker.onerror = slot.worker.onmessageerror = null;
    slot.worker.terminate();
  }
  function dispatch() {
    scheduled = false;
    while (!disposed && queue.length) {
      if (backgroundPaused && queue[0]?.request.priority === 'background') break;
      let slot = [...slots].find((s) => !s.job);
      if (!slot && slots.size >= concurrency) break;
      const job = queue.shift()!;
      try {
        if (!slot) {
          slot = { worker: options.spawn() };
          slots.add(slot);
        }
        start(slot, job);
      } catch {
        job.finish(new TaskError('worker'));
      }
    }
  }
  function schedule() {
    if (!disposed && !scheduled && queue.length) {
      scheduled = true;
      queueMicrotask(dispatch);
    }
  }
  function start(slot: Slot, job: Job) {
    clearTimeout(slot.timer);
    slot.job = job;
    const w = slot.worker;
    const fail = () => job.finish(new TaskError('worker'));
    w.onerror = (event) => {
      event.preventDefault();
      fail();
    };
    w.onmessageerror = fail;
    w.onmessage = ({ data }) => {
      if (slot.job !== job) return;
      const r = job.request;
      if (
        !valid(data, r.task) ||
        data.id !== r.id ||
        data.revision !== r.revision ||
        data.priority !== r.priority ||
        !('ok' in data) ||
        typeof data.ok !== 'boolean' ||
        data.body.length > maxBytes ||
        encoder.encode(data.body).length > maxBytes
      ) {
        job.finish(new TaskError('invalid'));
      } else if (!data.ok) job.finish(new TaskError('task'));
      else job.finish(undefined, data.body);
    };
    slot.timer = setTimeout(() => job.finish(new TaskError('timeout')), timeoutMs);
    w.postMessage(job.request);
  }
  function request(
    input: I,
    { scope = primary, revision, priority = 'interactive', signal }: RequestOptions,
  ): Promise<O> {
    return new Promise((resolve, reject) => {
      if (disposed) throw new TaskError('disposed');
      if (signal?.aborted) throw new TaskError('cancelled');
      if (!natural(revision) || !record(scope) || !['interactive', 'background'].includes(priority))
        throw new TaskError('invalid');
      const old = streams.get(scope);
      if (old && old.revision >= revision) throw new TaskError('stale');
      // Even if admission fails, an older completion must not overwrite this revision.
      old?.job?.finish(new TaskError('stale'));
      const stream: { revision: number; job?: Job } = { revision };
      streams.set(scope, stream);
      if (pending.size >= capacity) throw new TaskError('capacity');
      if (!task.input(input)) throw new TaskError('invalid');
      const body = JSON.stringify(input);
      if (typeof body !== 'string') throw new TaskError('invalid');
      if (total + body.length > maxBytes) throw new TaskError('capacity');
      const bytes = encoder.encode(body).length;
      if (total + bytes > maxBytes) throw new TaskError('capacity');
      const cancel = () => job.finish(new TaskError('cancelled'));
      const job: Job = {
        request: { id: ++next, revision, priority, task: task.name, body },
        bytes,
        finish(error, response) {
          if (!pending.delete(job)) return;
          total -= job.bytes;
          delete stream.job;
          signal?.removeEventListener('abort', cancel);
          const index = queue.indexOf(job);
          if (index >= 0) queue.splice(index, 1);
          if (!error) {
            try {
              resolve(decode(response!, task.output));
            } catch {
              error = new TaskError('invalid');
            }
          }
          if (error) reject(error);
          for (const slot of slots)
            if (slot.job === job) {
              clearTimeout(slot.timer);
              delete slot.job;
              // A synchronous computation cannot observe an abort message.
              if (error || idleMs === 0) retire(slot);
              else {
                slot.worker.onmessage = slot.worker.onerror = slot.worker.onmessageerror = null;
                slot.timer = setTimeout(() => retire(slot), idleMs);
              }
            }
          schedule();
        },
      };
      stream.job = job;
      signal?.addEventListener('abort', cancel, { once: true });
      total += bytes;
      pending.add(job);
      const firstBackground =
        priority === 'interactive'
          ? queue.findIndex((j) => j.request.priority === 'background')
          : -1;
      if (firstBackground < 0) queue.push(job);
      else queue.splice(firstBackground, 0, job);
      schedule();
    });
  }
  return {
    request,
    /** A foreground owner can defer the next batch without interrupting an active read. */
    pauseBackground(paused: boolean) {
      backgroundPaused = paused;
      if (!paused) schedule();
    },
    get stats() {
      return { pending: pending.size, workers: slots.size, bytes: total };
    },
    dispose() {
      disposed = true;
      for (const job of pending) job.finish(new TaskError('disposed'));
      for (const slot of slots) retire(slot);
    },
  };
}
