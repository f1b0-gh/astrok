import { createWorkerPool, TaskError } from '@astrokjs/worker';
import { createReader, type Edition, type Query } from '@astrokjs/semantic';
import { storyTask } from './task.ts';

export function explorer() {
  const pool = createWorkerPool(storyTask, {
    spawn: () => new Worker(new URL('./story.worker.ts', import.meta.url), { type: 'module' }),
    capacity: 1,
    concurrency: 1,
    maxBytes: 3 * 1024 * 1024,
    timeoutMs: 3000,
  });
  let revision = 0;
  let active = false;
  let pending: PromiseWithResolvers<void> | undefined;
  const reader = createReader({
    async run(request) {
      if (request.op !== 'walk') throw new TaskError('invalid');
      const current = ++revision;
      // Preserve the active module while it starts. Only the newest filter
      // selection may follow it, and only that selection may reach the UI.
      if (active) {
        pending?.reject(new TaskError('stale'));
        pending = Promise.withResolvers<void>();
        await pending.promise;
      }
      if (revision !== current) throw new TaskError('stale');
      active = true;
      try {
        const { edition, query } = request;
        const result = await pool.request({ edition, query }, { revision: current });
        if (revision !== current) throw new TaskError('stale');
        return { format: 'astrok-story/1', op: 'walk', result };
      } finally {
        active = false;
        pending?.resolve();
        pending = undefined;
      }
    },
  });
  return {
    walk: (edition: Edition, query: Query) => reader.walk(edition, query),
    dispose() {
      revision++;
      pending?.reject(new TaskError('disposed'));
      pending = undefined;
      pool.dispose();
    },
  };
}
