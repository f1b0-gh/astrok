import { taskHandler } from '@astrokjs/worker';
import { traceSchema } from '@astrokjs/semantic';
import { browserEngine } from '@astrokjs/semantic/browser';
import init, { run_json } from '../../.generated/wasm/astrok_semantic.js';
import { storyTask } from './task.js';

const engine = browserEngine(async () => {
  await init();
  return run_json;
});
const handle = taskHandler(storyTask, async ({ edition, query }) => {
  const response = await (await engine).run({ op: 'walk', edition, query });
  if ('error' in response || response.op !== 'walk') throw new Error('Invalid walk response');
  return traceSchema.parse(response.result);
});
self.onmessage = async ({ data }) => self.postMessage(await handle(data));
