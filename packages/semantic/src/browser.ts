import { decodeResponse, encodeRequest, type Engine } from './engine.js';
export type LoadWasm = () => Promise<(input: Uint8Array) => Uint8Array>;
export async function browserEngine(load: LoadWasm): Promise<Engine> {
  const run = await load();
  return {
    async run(request) {
      return decodeResponse(run(encodeRequest(request)));
    },
  };
}
