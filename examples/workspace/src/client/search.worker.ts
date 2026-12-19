import { knowledgeHandler } from '@astrokjs/worker/knowledge';
const handle = knowledgeHandler();
self.onmessage = async ({ data }) => self.postMessage(await handle(data));
