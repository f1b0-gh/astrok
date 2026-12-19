import { chromium } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const library = await readFile('packages/worker/dist/index.js', 'utf8');
const task = `
const input=x=>typeof x==='string';
export const task={name:'index',input,output:x=>Number.isSafeInteger(x)};
export function index(text){
 const counts=new Map();
 for(const term of text.toLowerCase().split(/\\s+/))counts.set(term,(counts.get(term)??0)+1);
 return counts.size;
}
`;
const files = {
  '/': '<textarea aria-label="Draft"></textarea>',
  '/pool.js': library,
  '/task.js': task,
  // Reviewed WAT for counting common targets in two 32-document link masks.
  // (module (func (export "shared") (param i32 i32) (result i32)
  //   local.get 0 local.get 1 i32.and i32.popcnt))
  '/intersection.js': `
    export const task={name:'intersection',
      input:v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff),
      output:n=>Number.isInteger(n)&&n>=0&&n<=32};
  `,
  '/pilot.js': `
    import {taskHandler} from './pool.js';
    import {task} from './intersection.js';
    const bytes=Uint8Array.of(0,97,115,109,1,0,0,0,1,7,1,96,2,127,127,1,
      127,3,2,1,0,7,10,1,6,115,104,97,114,101,100,0,0,10,10,1,8,0,32,0,32,1,113,105,11);
    const module=new WebAssembly.Module(bytes);
    const {shared}=new WebAssembly.Instance(module).exports;
    const handle=taskHandler(task,([a,b])=>shared(a,b));
    self.onmessage=async e=>self.postMessage(await handle(e.data));`,
  '/worker.js': `import {taskHandler} from './pool.js';
 import {task,index} from './task.js';
 const handle=taskHandler(task,index);
 self.onmessage=async e=>self.postMessage(await handle(e.data));`,
};
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ['--enable-precise-memory-info'],
});
try {
  const results = [];
  for (const slowdown of [1, 4])
    for (const mode of ['main', 'one', 'two', 'unavailable']) {
      const page = await browser.newPage({
        viewport: slowdown === 1 ? { width: 1280, height: 800 } : { width: 390, height: 844 },
      });
      const devtools = await page.context().newCDPSession(page);
      await devtools.send('Emulation.setCPUThrottlingRate', { rate: slowdown });
      await page.route('**/*', (route) => {
        const key = new URL(route.request().url()).pathname;
        if (!Object.hasOwn(files, key)) return route.abort();
        return route.fulfill({
          contentType: key === '/' ? 'text/html' : 'text/javascript',
          body: files[key],
        });
      });
      await page.goto('http://127.0.0.1/');
      if (slowdown === 1 && mode === 'one') {
        const masks = [
          [0, 0],
          [1, 2],
          [15, 5],
          [0xffffffff, 0xffffffff],
          [0x80000000, 0xff000000],
        ];
        const counts = await page.evaluate(async (masks) => {
          const { createWorkerPool } = await import('/pool.js');
          const { task } = await import('/intersection.js');
          const pool = createWorkerPool(task, {
            spawn: () => new Worker('/pilot.js', { type: 'module' }),
            capacity: 1,
            maxBytes: 32,
            timeoutMs: 3000,
          });
          try {
            const values = [];
            for (const [revision, pair] of masks.entries())
              values.push(await pool.request(pair, { revision }));
            return values;
          } finally {
            pool.dispose();
          }
        }, masks);
        assert.deepEqual(
          counts,
          masks.map(([a, b]) => ((a & b) >>> 0).toString(2).replaceAll('0', '').length),
        );
        console.log('Dedicated worker WASM parity', counts);
      }
      const row = await page.evaluate(async (mode) => {
        const { createWorkerPool } = await import('/pool.js');
        const { task, index } = await import('/task.js');
        const text = Array.from({ length: 30000 }, (_, i) => 'item' + i).join(' ');
        const latency = [];
        const draft = document.querySelector('textarea');
        let peak = 0,
          bytes = 0;
        const sample = () => (peak = Math.max(peak, performance.memory.usedJSHeapSize));
        const input = async () => {
          const now = performance.now();
          await new Promise((resolve) => setTimeout(resolve, 0));
          draft.value += 'x';
          draft.dispatchEvent(new Event('input'));
          latency.push(performance.now() - now);
          sample();
        };
        const pool = createWorkerPool(task, {
          concurrency: mode === 'two' ? 2 : 1,
          spawn() {
            if (mode === 'unavailable') throw new Error('disabled');
            const worker = new Worker('/worker.js', { type: 'module' });
            const send = worker.postMessage.bind(worker);
            worker.postMessage = (message) => {
              bytes += new TextEncoder().encode(JSON.stringify(message)).length;
              send(message);
            };
            return worker;
          },
        });
        async function run(i) {
          if (mode === 'main') return index(text);
          try {
            return await pool.request(text, { scope: {}, revision: i, priority: 'background' });
          } catch (error) {
            if (mode !== 'unavailable' || error.code !== 'worker') throw error;
            return 0;
          }
        }
        const start = performance.now();
        const unique = await run(0);
        const coldMs = performance.now() - start;
        const begin = performance.now();
        let done = 0;
        try {
          for (let i = 0; i < 12; i++) {
            const typing = input();
            const values = await Promise.all([run(i * 2 + 1), run(i * 2 + 2)]);
            if (values.some((value) => value !== unique)) throw Error('Different index');
            done += values.length;
            await typing;
          }
          const duration = performance.now() - begin;
          latency.sort((a, b) => a - b);
          return {
            mode,
            coldMs,
            unique,
            requestBytes: bytes,
            peakPageHeapBytes: peak,
            medianMs: latency[Math.floor(latency.length / 2)],
            p95Ms: latency[Math.ceil(latency.length * 0.95) - 1],
            indexesPerSecond: unique ? (done * 1000) / duration : 0,
            typed: draft.value.length,
          };
        } finally {
          pool.dispose();
        }
      }, mode);
      assert.equal(row.unique, mode === 'unavailable' ? 0 : 30000);
      assert.equal(row.typed, 12);
      results.push({ slowdown, ...row });
      await page.context().close();
    }
  await mkdir('harness', { recursive: true });
  await writeFile(
    'harness/workers.json',
    JSON.stringify({ browser: browser.version(), results }, null, 2) + '\n',
  );
  console.table(results);
} finally {
  await browser.close();
}
