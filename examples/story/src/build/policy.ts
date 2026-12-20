import type { Bundle } from '@astrokjs/okf';
import { digest } from './inventory.js';

export interface Publication {
  root: string;
  url: string;
  downloads: boolean;
  documents: Record<string, string>;
}

// loadSite checks a clone, so a mismatch must reject the entire publication.
export function siteOptions(view: Publication) {
  return {
    root: view.root,
    base: view.url,
    strictLinks: true,
    search: view.downloads,
    policy(bundle: Bundle) {
      if (
        bundle.warnings.length ||
        bundle.assets.size ||
        bundle.documents.length !== Object.keys(view.documents).length ||
        bundle.documents.some((doc) => digest(doc.source) !== view.documents[doc.path])
      )
        throw new Error('Bundle differs from approval');
    },
  };
}
