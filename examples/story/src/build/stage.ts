import { mkdir, mkdtempDisposable, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createReader, type Delta, type Edition, type Source } from '@astrokjs/semantic';
import { nativeEngine } from '@astrokjs/semantic/node';
import { loadSite } from '@astrokjs/okf/site';
import { readReport } from '../bindings/hosts.js';
import { evidenceLabel } from '../bindings/receipts.js';
import { authorize, type ApprovedSelection } from './approval.js';
import { digest, reserve } from './inventory.js';
import { siteOptions, type Publication } from './policy.js';

const binary = resolve(
  import.meta.dirname,
  '../../../../crates/astrok-semantic/target/debug/astrok-semantic',
);
const editionLimit = 1024 * 1024;

export interface Citation extends Source {
  url: string;
  raw: string;
  title: string;
}
export interface View extends Publication {
  edition: Edition;
  title: string;
  prefix: string;
  evidenceLabel: string;
  sources: Citation[];
}

export interface StagedReader {
  base: string;
  mode: 'static' | 'enhance' | 'explore';
  views: View[];
  delta?: Delta;
  outputs: string[];
  directory: string;
  dispose(): Promise<void>;
}

export async function prepare(selection: ApprovedSelection): Promise<StagedReader> {
  const { workspace = tmpdir() } = selection;
  const { snapshots, base, mode, downloads, extra } = await authorize(selection);
  const pair = snapshots.length === 2;
  let bytes = 0;
  for (const { files } of snapshots) {
    for (const data of files.values()) bytes = reserve(bytes, data.length);
    bytes = reserve(bytes, editionLimit);
  }
  const scratch = await mkdtempDisposable(join(workspace, 'story-stage-'));
  const directory = scratch.path;
  const views: View[] = [];
  const outputs: string[] = pair ? ['index.html'] : [];
  try {
    const reader = createReader(nativeEngine(binary));
    for (const [index, snapshot] of snapshots.entries()) {
      const prefix = pair ? (index === 0 ? 'before/' : 'after/') : '';
      const url = base + prefix;
      const cut = join(directory, 'editions', snapshot.id);
      const root = join(cut, 'knowledge');
      await mkdir(root, { recursive: true });
      const documents: Record<string, string> = {};
      for (const [name, data] of snapshot.files) {
        if (!name.startsWith('knowledge/')) continue;
        documents[name.slice('knowledge/'.length)] = digest(data);
        await writeFile(join(cut, name), data, { flag: 'wx' });
      }
      const publication = { url, root, downloads, documents };
      const site = await loadSite(siteOptions(publication));
      const edition = await reader.inspect(readReport(snapshot.report, site));
      const encoded = JSON.stringify(edition);
      if (Buffer.byteLength(encoded) > editionLimit) throw new Error('Edition capacity exceeded');
      await writeFile(join(cut, 'story.json'), encoded, { flag: 'wx' });
      const sources = edition.sources.map((source) => {
        const doc = site.manifest.documents.find((d) => d.id === source.documentId);
        if (!doc || !doc.headings.includes(source.fragment))
          throw new Error('Unresolved source fragment');
        return {
          ...source,
          title: doc.title,
          url: doc.url + '#' + encodeURIComponent(source.fragment),
          raw: doc.sourceUrl,
        };
      });
      const title = site.documents.find((doc) => doc.path === 'index.md')?.title;
      if (!title) throw new Error('Expected an approved index');
      views.push({
        ...publication,
        edition,
        title,
        sources,
        prefix,
        evidenceLabel: evidenceLabel(edition.scope.audience, { kind: 'synthetic' }),
      });
      for (const doc of site.documents) outputs.push(doc.url.slice(base.length) + 'index.html');
      for (const name of site.raw.keys()) outputs.push(prefix + 'okf/' + name);
      for (const path of extra) if (path !== 'okf/search.json') outputs.push(prefix + path);
    }
    const result: StagedReader = {
      directory,
      base,
      mode,
      views,
      outputs: outputs.sort(),
      dispose: () => scratch.remove(),
    };
    const [before, after] = views;
    if (before && after) result.delta = await reader.compare(before.edition, after.edition);
    return result;
  } catch (error) {
    await scratch.remove();
    throw error;
  }
}
