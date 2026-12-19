export interface CampaignOptions {
  /** Arguments for the Node fixture. It must bind the supplied port on 127.0.0.1. */
  fixture: (temporaryDirectory: string, port: string) => string[];
  spec: string;
  origin: string;
  output: string;
  build: string;
  /** Fail exploratory runs that did not reach these logged actions. */
  required?: readonly string[];
  /** A reviewed article and the named properties exported by this specification. */
  claims?: {
    article: { path: string; sourceRevision: string; properties?: unknown; verification?: unknown };
    registered: readonly string[];
    scope: string;
  };
}
export function campaign(options: CampaignOptions): Promise<void>;
