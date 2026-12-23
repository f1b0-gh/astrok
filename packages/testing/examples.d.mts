export declare const ATKA_NATIVE_PROFILE: 'atka-native/1';

/** A small web-only Atka bundle. Keys are reviewed logical filenames, never paths to read. */
export interface WebReview {
  lock: unknown;
  documents: Record<string, string>;
  declarations: {
    format: 1;
    bindings: Record<string, { target: 'web'; module: string; export: string; files: string[] }>;
  };
  files: Record<string, string | Uint8Array>;
  cases: readonly {
    id: string;
    source: string;
    line: number;
    binding: string;
    input: unknown;
    expect: unknown;
  }[];
}
export interface WebReceipt {
  profile: typeof ATKA_NATIVE_PROFILE;
  spec: string;
  bindings: string;
  cases: { id: string; line: number; binding: string; artifact: string; digest: string }[];
}
export function reviewWebExamples(bundle: WebReview): {
  accept(report: unknown): WebReceipt;
  current(receipt: unknown): boolean;
};
