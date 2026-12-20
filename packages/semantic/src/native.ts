import { spawn } from 'node:child_process';
import { isAbsolute } from 'node:path';
import { decodeResponse, encodeRequest, maxResponse, type Engine } from './engine.js';

export function nativeEngine(binary: string): Engine {
  if (!isAbsolute(binary)) throw new Error('Provide an absolute path to the native reader');
  return {
    async run(request) {
      const input = encodeRequest(request);
      return new Promise((resolve, reject) => {
        const child = spawn(binary, [], {
          timeout: 10000,
          killSignal: 'SIGKILL',
          stdio: ['pipe', 'pipe', 'ignore'],
        });
        const chunks: Buffer[] = [];
        let size = 0;
        child.on('error', reject);
        child.stdin.on('error', reject);
        child.stdout.on('error', reject);
        child.stdout.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxResponse) {
            child.kill('SIGKILL');
            reject(new Error('LimitExceeded'));
            return;
          }
          chunks.push(chunk);
        });
        child.on('close', (code) => {
          try {
            if (code !== 0 && code !== 2) throw new Error('Native reader failed');
            const response = decodeResponse(Buffer.concat(chunks));
            if ((code === 2) !== 'error' in response) throw new Error('Invalid reader exit status');
            resolve(response);
          } catch (error) {
            reject(error);
          }
        });
        child.stdin.end(input);
      });
    },
  };
}
