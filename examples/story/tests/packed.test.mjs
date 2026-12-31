import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { cp, mkdtempDisposable, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root = fileURLToPath(new URL('../../../', import.meta.url));

test('packed_reader_has_no_workspace_dependency', async () => {
  await using project = await mkdtempDisposable(join(tmpdir(), 'semantic-package-'));
  const cwd = project.path;
  const run = (file, args, dir = cwd) =>
    execFileSync(file, args, { cwd: dir, encoding: 'utf8', timeout: 180000, stdio: 'pipe' });
  const dependencies = {};
  for (const name of ['okf', 'semantic']) {
    const [pack] = JSON.parse(
      run(
        'npm',
        ['pack', '--json', '--ignore-scripts', '--pack-destination', cwd],
        join(root, 'packages', name),
      ),
    );
    const tarball = await readFile(join(cwd, pack.filename));
    assert.equal(pack.integrity, 'sha512-' + createHash('sha512').update(tarball).digest('base64'));
    for (const doc of ['README.md', 'ARCHITECTURE.md'])
      assert.ok(
        pack.files.some((entry) => entry.path === doc),
        doc,
      );
    for (const entry of pack.files)
      assert.match(entry.path, /^(dist\/|package\.json$|(?:README|ARCHITECTURE)\.md$|LICENSE)/);
    dependencies[pack.name] = 'file:./' + pack.filename;
  }
  await writeFile(
    join(cwd, 'package.json'),
    JSON.stringify({ name: 'story-consumer', type: 'module', private: true, dependencies }),
  );
  run('npm', [
    'install',
    '--ignore-scripts',
    '--no-fund',
    '--no-audit',
    '--omit=optional',
    '--prefer-offline',
  ]);
  await cp(join(root, 'examples/story/fixtures/author/knowledge'), join(cwd, 'knowledge'), {
    recursive: true,
  });
  const manifest = JSON.parse(
    await readFile(join(cwd, 'node_modules/@astrokjs/semantic/package.json')),
  );
  assert.notEqual(manifest.private, true);
  assert.equal(manifest.publishConfig.access, 'public');
  for (const file of ['LICENSE', 'LICENSE-MIT', 'LICENSE-APACHE', 'README.md']) {
    assert.ok((await readFile(join(cwd, 'node_modules/@astrokjs/semantic', file))).length);
  }
  assert.deepEqual(Object.keys(manifest.exports), ['.', './node', './browser', './sqlite']);
  for (const entry of Object.values(manifest.exports)) {
    for (const path of [entry.types, entry.import])
      assert.ok((await readFile(join(cwd, 'node_modules/@astrokjs/semantic', path))).length);
  }
  const code = `
 import {createReader} from '@astrokjs/semantic';
 import {browserEngine} from '@astrokjs/semantic/browser';
 import {compileEdition} from '@astrokjs/semantic/node';
 import {loadSite} from '@astrokjs/okf/site';
 const edition=compileEdition(await loadSite({strictLinks:true}),{
  scope:{space:'demo',caseId:'crossing',audience:'test',policy:'1'},editionId:'first',
  position:{kind:'revision',branch:'main',revision:1},priorPredicates:['scene:challenges']});
 const reader=createReader({async run(){return {op:'inspect',format:'astrok-story/1',result:edition}}});
 if((await reader.inspect(edition)).claims.length!==2 || typeof browserEngine!=='function') throw new Error('Reader failed');
 `;
  await writeFile(join(cwd, 'check.mts'), code);
  for (const [module, resolution] of [
    ['NodeNext', 'NodeNext'],
    ['ESNext', 'Bundler'],
  ]) {
    run(process.execPath, [
      join(root, 'node_modules/typescript/bin/tsc'),
      '--strict',
      '--target',
      'ES2024',
      '--module',
      module,
      '--moduleResolution',
      resolution,
      '--noEmit',
      '--skipLibCheck',
      'check.mts',
    ]);
  }
  run(process.execPath, ['check.mts']);
  assert.throws(
    () => run(process.execPath, ['-e', "require.resolve('@astrokjs/semantic/dist/index.js')"]),
    /ERR_PACKAGE_PATH_NOT_EXPORTED/,
  );
  // A fresh import with no Node built-ins, framework, host, or SQLite allowed.
  run(process.execPath, [
    '--input-type=module',
    '-e',
    `
 import {registerHooks} from 'node:module';
 registerHooks({resolve(spec,ctx,next){
  if(!spec.startsWith('.') && !['@astrokjs/semantic','@astrokjs/semantic/browser','zod'].includes(spec))throw Error('Unexpected root import '+spec);
  return next(spec,ctx);
 }});
 await import('@astrokjs/semantic');
 await import('@astrokjs/semantic/browser');`,
  ]);
});
