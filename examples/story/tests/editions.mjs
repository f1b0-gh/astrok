import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadSite } from '@astrokjs/okf/site';
import { readReport } from '../dist/bindings/hosts.js';

export const binary = fileURLToPath(
  new URL('../../../crates/astrok-semantic/target/debug/astrok-semantic', import.meta.url),
);
export async function cut(name) {
  const url = new URL(
    '../fixtures/' + (name.startsWith('r') ? 'ferry/' : 'withdrawal/') + name + '/',
    import.meta.url,
  );
  const report = JSON.parse(await readFile(new URL('public.json', url), 'utf8'));
  return readReport(
    report,
    await loadSite({ root: fileURLToPath(new URL('knowledge/', url)), strictLinks: true }),
  );
}
