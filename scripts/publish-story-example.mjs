import { prepareStory, run } from './story-tools.mjs';
const args = process.argv.slice(2);
prepareStory({ browser: args.includes('--explore') });
run(process.execPath, 'scripts/build-story.mjs', ...args);
