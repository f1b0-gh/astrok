import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { inventory } from './dist/index.js';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

/** Run a reviewed specification on an isolated loopback fixture. Requires the Bombadil CLI on PATH. */
export async function campaign({ fixture, spec, origin, output, build, required = [], claims }) {
  const url = new URL(origin);
  if (
    url.protocol !== 'http:' ||
    url.hostname !== '127.0.0.1' ||
    !url.port ||
    url.username ||
    url.password
  )
    throw Error('A loopback fixture with a dedicated port is required');
  const { REPLAY, SHRINK, SECONDS_LIMIT = '15' } = process.env;
  if (REPLAY && SHRINK) throw Error('Choose a single trace operation');
  if (!/^([1-9]\d?|[1-5]\d\d|600)$/.test(SECONDS_LIMIT))
    throw RangeError('Set a limit of 1–600 seconds');
  await mkdir(output, { recursive: true });
  const directory = await mkdtemp(join(output, 'run-'));
  const dir = await mkdtemp(join(tmpdir(), 'astrok-browser-'));
  console.log('Private report', directory, 'fixture', dir);
  const trace = join(directory, 'capture.bin');
  // Rewriting inline scripts would invalidate an application's CSP hashes.
  const args = [
    'browser',
    SHRINK ? 'shrink' : 'test',
    '--headless',
    '--instrument-javascript',
    'files',
    '--output-path',
    trace,
  ];
  if (REPLAY) args.push('--reproduce', resolve(REPLAY));
  else {
    args.push('--time-limit', SECONDS_LIMIT + 's');
    if (SHRINK) args.push('--trace', resolve(SHRINK), '--parallelism', '1');
    else args.push('--exit-on-violation');
  }
  args.push(origin, spec);
  const version = execFileSync('bombadil', ['--version'], { encoding: 'utf8' }).trim();
  const revision = createHash('sha256')
    .update(await readFile(spec))
    .digest('hex');
  const registry = new Map(
    (claims?.registered ?? []).map((property) => [
      property,
      [
        {
          test: spec,
          revision,
          tool: 'bombadil',
          toolVersion: version,
          kind: 'browser',
          scope: claims.scope,
        },
      ],
    ]),
  );
  const articles = claims ? [claims.article] : [];
  const selected = inventory(articles, registry, build, []);
  const start = Date.now();
  const server = spawn(process.execPath, fixture(dir, url.port), {
    env: { ...process.env, PORT: url.port },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  try {
    await Promise.race([
      once(server.stdout, 'data'),
      once(server, 'exit').then(() => {
        throw Error('Fixture exited');
      }),
    ]);
    const run = spawn('bombadil', args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: REPLAY ? 120000 : (Number(SECONDS_LIMIT) + 60) * 1000,
    });
    let log = '';
    for (const stream of [run.stdout, run.stderr])
      stream.on('data', (chunk) => {
        process.stdout.write(chunk);
        log += chunk;
      });
    const [code, signal] = await once(run, 'close');
    const lines = log.split(/\r?\n/);
    const reached = new Set(
      lines.flatMap((line) => {
        const step = /^\d+:\d+\.\d+ (.+)$/.exec(line);
        return step ? [step[1]] : [];
      }),
    );
    const missing = REPLAY || SHRINK ? [] : required.filter((action) => !reached.has(action));
    // Only fresh runs that reached the required actions can support a passing claim.
    const observations = selected.flatMap((row) => {
      if (SHRINK) return [];
      if (lines.includes(row.property + ' was violated:')) return [{ ...row, result: 'failed' }];
      if (code === 0 && !REPLAY && !missing.length && required.length)
        return [{ ...row, result: 'passed' }];
      return [];
    });
    const results = inventory(articles, registry, build, observations);
    await writeFile(join(directory, 'claims.json'), JSON.stringify(results, null, 2) + '\n');
    await writeFile(join(directory, 'run.log'), log);
    await writeFile(
      join(directory, 'run.json'),
      JSON.stringify(
        {
          build,
          spec,
          origin,
          version,
          fixture: 'empty',
          args,
          elapsed: Date.now() - start,
          code,
          signal,
          missing,
        },
        null,
        2,
      ),
    );
    if (code !== 0) throw Error('Campaign failed. Check ' + directory);
    if (missing.length) throw Error('Campaign missed required actions ' + missing.join(', '));
  } finally {
    if (server.exitCode === null && server.signalCode === null) {
      server.kill();
      await once(server, 'exit');
    }
    await rm(dir, { recursive: true, force: true });
  }
}
