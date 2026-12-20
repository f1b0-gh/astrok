import { z } from 'zod';
import { familySchema } from './gamma.js';
import { gapSchema, id, predicate, type Edition } from './schema.js';
import { editionBytes, readJson } from './wire.js';

const key = z.string().min(1).max(128);
const filters = {
  start: key,
  target: key.optional(),
  direction: z.enum(['in', 'out', 'both']).optional(),
  maxDepth: z.int().min(0).max(8).optional(),
  maxNodes: z.int().min(1).max(500).optional(),
  maxEdges: z.int().min(1).max(2000).optional(),
};
export const querySchema = z.discriminatedUnion('layer', [
  z.strictObject({ ...filters, layer: z.literal('claims'), predicate: predicate.optional() }),
  z.strictObject({
    ...filters,
    layer: z.literal('gamma'),
    context: z.string().min(1).optional(),
    relationId: key.optional(),
    family: familySchema.optional(),
  }),
]);
export const traceSchema = z.strictObject({
  nodes: z.array(key).max(500),
  steps: z
    .array(
      z.strictObject({
        from: key,
        to: key,
        label: z.string(),
        edgeId: key.nullable(),
        stType: z.int().min(-3).max(3).nullable(),
        sourceIds: z.array(key),
      }),
    )
    .max(2000),
  truncated: z.boolean(),
  cycles: z.boolean(),
  stopReason: z.enum(['found', 'exhausted', 'depth_limit', 'node_limit', 'edge_limit']),
  gaps: z.array(gapSchema),
});
export const deltaSchema = z.strictObject({
  axes: z.array(z.enum(['branch', 'editionId', 'revision', 'effectiveAt', 'knownAt'])),
  added: z.array(id),
  removed: z.array(id),
  changed: z.array(
    z.strictObject({
      id,
      fields: z.array(
        z.enum([
          'subject',
          'value',
          'order',
          'source',
          'support',
          'gaps',
          'gapState',
          'gapQuestion',
          'explanations',
          'gapSupport',
          'gapChallenge',
          'observations',
          'replaces',
          'links',
        ]),
      ),
      before: id,
      after: id,
    }),
  ),
  gammaChanges: z.array(key),
});
export type Delta = z.output<typeof deltaSchema>;
export type Query = z.output<typeof querySchema>;
export type Trace = z.output<typeof traceSchema>;
export type Report = Edition;
export type Request =
  | { op: 'inspect'; edition: Edition }
  | { op: 'walk'; edition: Edition; query: Query }
  | { op: 'compare'; before: Edition; after: Edition };
const op = z.enum(['inspect', 'walk', 'compare']);
const format = z.literal('astrok-story/1');
export const responseSchema = z.union([
  z.strictObject({ format, op, result: z.unknown().refine((value) => value !== undefined) }),
  z.strictObject({
    format,
    op: op.nullable(),
    error: z.enum([
      'InvalidInput',
      'LimitExceeded',
      'UnavailableTarget',
      'InvalidGamma',
      'ScopeMismatch',
      'EditionConflict',
      'PositionMismatch',
      'InvalidQuery',
    ]),
  }),
]);
export type Response = z.output<typeof responseSchema>;
export interface Engine {
  run(request: Request): Promise<Response>;
}
export const maxResponse = 2 * editionBytes;
export function encodeRequest(request: Request): Uint8Array {
  const data = new TextEncoder().encode(JSON.stringify(request));
  if (data.length > 3 * editionBytes) throw new Error('LimitExceeded');
  return data;
}
export function decodeResponse(bytes: Uint8Array): Response {
  return responseSchema.parse(readJson(bytes, maxResponse));
}
