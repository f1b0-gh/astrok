import { browserTests, manifest, prepareStory, run, suites, testStory } from './story-tools.mjs';
run('cargo', 'fmt', '--manifest-path', manifest, '--check');
run(
  'cargo',
  'clippy',
  '--locked',
  '--manifest-path',
  manifest,
  '--all-targets',
  '--',
  '-D',
  'warnings',
);
run('cargo', 'test', '--locked', '--manifest-path', manifest);
prepareStory({ browser: true });
testStory(suites.filter((name) => name !== 'host-contract'));
browserTests();
