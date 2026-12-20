import { parseEdition, type Edition } from './schema.js';
import { readJson, editionBytes } from './wire.js';
export { parseEdition, gapSchema, positionSchema, scopeSchema } from './schema.js';
export type {
  Edition,
  Scope,
  Position,
  Source,
  Claim,
  Anchor,
  Link,
  Gap,
  Observation,
  Explanation,
} from './schema.js';
export function decodeEdition(input: Uint8Array | string): Edition {
  return parseEdition(readJson(input, editionBytes));
}
export { createReader, type Reader } from './reader.js';
export type { Query, Report, Delta, Trace, Engine, Request, Response } from './engine.js';
export type { Gamma } from './gamma.js';
export { querySchema, traceSchema } from './engine.js';
