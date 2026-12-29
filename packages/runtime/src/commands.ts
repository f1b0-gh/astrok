import { getOwner, onCleanup } from 'solid-js';

export type Delivery<T> =
  | { status: 'accepted'; value: T }
  | { status: 'conflict' | 'rejected'; error: unknown }
  | { status: 'uncertain'; error: unknown };
export type CommandResult<T> = Delivery<T> | { status: 'cancelled' | 'disposed' };
export interface CommandOptions<S, I, T> {
  encode(input: I, requestId: string): string | Uint8Array;
  makeRequestId(): string;
  transport(scope: S, bytes: Uint8Array, signal: AbortSignal): Promise<Delivery<T>>;
  capacity?: number;
}
export interface CommandQueue<S, I, T> {
  submit(scope: S, input: I): Promise<CommandResult<T>>;
  retry(scope: S): Promise<CommandResult<T>>;
  /** Confirm authoritative state for the uncertain request and discard dependent edits. */
  reconcile(
    scope: S,
    confirm: (requestId: string, signal: AbortSignal) => boolean | Promise<boolean>,
  ): Promise<boolean>;
  paused(scope: S): boolean;
  dispose(): void;
}
interface Entry<T> {
  requestId: string;
  bytes: Uint8Array;
  resolve(result: CommandResult<T>): void;
}
interface Lane<T> {
  entries: Entry<T>[];
  controller: AbortController | undefined;
  paused: boolean;
}

/** One FIFO per scope. The encoder must include the supplied ID and observed revision.
 * A thrown transport error means delivery is unknown, never permission to resubmit.
 */
export function createCommandQueue<S, I, T>(
  options: CommandOptions<S, I, T>,
): CommandQueue<S, I, T> {
  const lanes = new Map<S, Lane<T>>();
  const capacity = options.capacity ?? 16;
  if (!Number.isSafeInteger(capacity) || capacity < 1)
    throw new RangeError('Invalid command capacity');
  let disposed = false;
  async function run(scope: S, lane: Lane<T>): Promise<void> {
    const head = lane.entries[0];
    if (!head || lane.controller || lane.paused || disposed) return;
    const controller = new AbortController();
    lane.controller = controller;
    let result: Delivery<T>;
    try {
      result = await options.transport(scope, head.bytes.slice(), controller.signal);
      if (!['accepted', 'uncertain', 'conflict', 'rejected'].includes(result.status))
        throw new Error('Unknown delivery status');
    } catch (error) {
      result = { status: 'uncertain', error };
    }
    if (disposed) return;
    lane.controller = undefined;
    head.resolve(result);
    if (result.status === 'uncertain') {
      lane.paused = true;
      return;
    }
    lane.entries.shift();
    if (result.status !== 'accepted') {
      // Following commands may depend on the failed revision. Require reconciliation.
      for (const item of lane.entries.splice(0)) item.resolve({ status: 'cancelled' });
    }
    if (!lane.entries.length) lanes.delete(scope);
    else void run(scope, lane);
  }
  const queue: CommandQueue<S, I, T> = {
    paused: (scope) => lanes.get(scope)?.paused ?? false,
    async submit(scope, input) {
      if (disposed) return { status: 'disposed' };
      const lane: Lane<T> = lanes.get(scope) ?? {
        entries: [],
        controller: undefined,
        paused: false,
      };
      if (lane.paused) throw new Error('Scope requires explicit retry or reconciliation');
      if (lane.entries.length >= capacity) throw new Error('Command queue is full');
      const requestId = options.makeRequestId();
      const encoded = options.encode(input, requestId);
      const bytes =
        typeof encoded === 'string' ? new TextEncoder().encode(encoded) : new Uint8Array(encoded);
      return new Promise<CommandResult<T>>((resolve) => {
        lane.entries.push({ requestId, bytes, resolve });
        lanes.set(scope, lane);
        void run(scope, lane);
      });
    },
    async retry(scope) {
      if (disposed) return { status: 'disposed' };
      const lane = lanes.get(scope);
      const head = lane?.entries[0];
      if (!lane?.paused || !head) throw new Error('No uncertain command to retry');
      if (lane.controller) throw new Error('Reconciliation in progress');
      return new Promise<CommandResult<T>>((resolve) => {
        lane.paused = false;
        head.resolve = resolve;
        void run(scope, lane);
      });
    },
    async reconcile(scope, confirm) {
      if (disposed) return false;
      const lane = lanes.get(scope);
      const head = lane?.entries[0];
      if (!lane?.paused || !head) throw new Error('No uncertain command to reconcile');
      if (lane.controller) throw new Error('Reconciliation in progress');
      const controller = new AbortController();
      lane.controller = controller;
      try {
        const stopped = new Promise<false>((resolve) => {
          controller.signal.addEventListener('abort', () => resolve(false), { once: true });
        });
        const confirmed = await Promise.race([confirm(head.requestId, controller.signal), stopped]);
        if (disposed || confirmed !== true) return false;
        // The head already resolved as uncertain. Its dependents used the old revision.
        lanes.delete(scope);
        for (const entry of lane.entries.slice(1)) entry.resolve({ status: 'cancelled' });
        return true;
      } finally {
        lane.controller = undefined;
      }
    },
    dispose() {
      disposed = true;
      for (const lane of lanes.values()) {
        lane.controller?.abort();
        for (const entry of lane.entries.splice(0)) entry.resolve({ status: 'disposed' });
      }
      lanes.clear();
    },
  };
  if (getOwner()) onCleanup(queue.dispose);
  return queue;
}
