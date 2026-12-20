import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { loadSite } from '@astrokjs/okf/site';
import { parseEdition } from '@astrokjs/semantic';
import { readReport } from '../dist/bindings/hosts.js';
import { checkMerge } from '../../../scripts/check-story-merge.mjs';

const directory = join(import.meta.dirname, '../fixtures/ferry/r1');
const publicCut = JSON.parse(await readFile(join(directory, 'public.json'), 'utf8'));
const base = readReport(
  publicCut,
  await loadSite({ root: join(directory, 'knowledge'), strictLinks: true }),
);

function branches() {
  const copy = (editionId) => structuredClone({ ...base, editionId });
  const left = copy('left');
  const right = copy('right');
  const merged = copy('merged');
  left.claims[1].value = merged.claims[1].value = 'testimony';
  right.claims[2].subject = merged.claims[2].subject = 'crossing';
  return { left, right, merged };
}

test('clean_text_merge_can_lose_a_claim', () => {
  const { left, right, merged } = branches();
  const check = (candidate, choices = []) => checkMerge(base, left, right, candidate, choices);
  assert.deepEqual(check(merged), []);
  const dropped = structuredClone(merged);
  dropped.claims.pop();
  dropped.links.pop();
  assert.equal(parseEdition(dropped).claims.length, 2);
  assert.ok(check(dropped).some((c) => c.id === 'baker'));

  right.claims[1].value = 'statement';
  assert.ok(check(merged).some((c) => c.id === 'porter'));
  const choice = { kind: 'claim', id: 'porter', value: left.claims[1] };
  assert.deepEqual(check(merged, [choice]), []);
  assert.ok(check(merged, [{ ...choice, value: right.claims[1] }]).length);
  assert.ok(check(merged, [choice, choice]).length);
  assert.ok(check(merged, [{ ...choice, id: 'absent' }]).length);
});

test('missing evidence, changed predicates and reused identities block approval', () => {
  const { left, right, merged } = branches();
  const check = () => checkMerge(base, left, right, merged, []);
  right.links[2].predicate = 'scene:corroborates';
  assert.ok(check().some((c) => c.id === 'baker'));
  merged.links[2].predicate = 'scene:corroborates';
  assert.deepEqual(check(), []);
  left.sources.pop();
  assert.ok(check().length);
  left.sources = structuredClone(base.sources);
  merged.sources[0].excerpt += 'unreviewed';
  assert.ok(check().length);
  merged.sources = structuredClone(base.sources);
  merged.editionId = left.editionId;
  assert.ok(check().length);
  merged.editionId = 'new';
  merged.position.revision = 7;
  assert.ok(check().length);
  merged.position.revision = 1;
  merged.priorPredicates = [];
  assert.ok(check().length);
});

test('Git, JJ and exported files preserve the approved clock and identities', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'astrok-merge-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(
      ([key]) => !key.startsWith('GIT_') && !key.startsWith('JJ_'),
    ),
  );
  const run = (cmd, ...args) =>
    execFileSync(cmd, args, {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...environment,
        GIT_AUTHOR_NAME: 'Pilot',
        GIT_AUTHOR_EMAIL: 'pilot@example.invalid',
        GIT_COMMITTER_NAME: 'Pilot',
        GIT_COMMITTER_EMAIL: 'pilot@example.invalid',
        GIT_CONFIG_GLOBAL: '/dev/null',
        GIT_CONFIG_NOSYSTEM: '1',
        JJ_CONFIG: '/dev/null',
      },
    });
  const { left, right, merged } = branches();
  const rows = [base, left, right, merged];
  const files = ['base.json', 'left.json', 'right.json', 'candidate.json'];
  for (const [index, name] of files.entries())
    await writeFile(join(root, name), JSON.stringify(rows[index]));
  const cli = join(import.meta.dirname, '../../../scripts/check-story-merge.mjs');
  assert.deepEqual(JSON.parse(run(process.execPath, cli, ...files)), []);
  const refs = ['review', 'left', 'right', 'candidate'];
  run('git', 'init', '-q', '-b', refs[0]);
  for (const [index, ref] of refs.entries()) {
    if (index) run('git', 'switch', '-q', '-c', ref, refs[0]);
    await writeFile(join(root, 'story.json'), JSON.stringify(rows[index]));
    run('git', 'add', 'story.json');
    run('git', 'commit', '-qm', ref);
  }
  const readGit = () => refs.map((ref) => JSON.parse(run('git', 'show', ref + ':story.json')));
  const gitRows = readGit();
  assert.deepEqual(gitRows, rows);
  assert.deepEqual(checkMerge(...gitRows, []), []);
  const old = run('git', 'rev-parse', 'HEAD');
  run('git', 'commit', '-q', '--amend', '-m', 'Rewrite review description');
  assert.notEqual(run('git', 'rev-parse', 'HEAD'), old);
  assert.deepEqual(readGit(), rows);

  try {
    run('jj', '--version');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    t.diagnostic('JJ unavailable. Checked Git and plain files only.');
    return;
  }
  run('jj', 'git', 'init', '--colocate');
  const jjRows = refs.map((ref) => JSON.parse(run('jj', 'file', 'show', '-r', ref, 'story.json')));
  assert.deepEqual(jjRows, rows);
  assert.deepEqual(checkMerge(...jjRows, []), []);
});
