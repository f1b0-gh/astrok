import { browserTests, prepareStory, suites, testStory } from './story-tools.mjs';
const args = process.argv.slice(2);
if (args[0] === '--browser') {
  prepareStory({ browser: true });
  browserTests(args.slice(1));
} else {
  const selected = args.length ? args : suites.filter((name) => name !== 'host-contract');
  if (!selected.length || selected.some((name) => !suites.includes(name)))
    throw new Error('Expected story suites from ' + suites.join(', '));
  const native = selected.some((name) =>
    [
      'approval',
      'boundaries',
      'gamma',
      'incremental',
      'isolation',
      'native',
      'ownership',
      'static',
      'scene',
      'wasm',
      'wire',
    ].includes(name),
  );
  prepareStory({ native, browser: selected.includes('wasm') });
  testStory(selected);
}
