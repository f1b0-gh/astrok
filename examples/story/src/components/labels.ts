import type { Position } from '@astrokjs/semantic';
import type { View } from '../build/stage.js';

export function sharedUtcDay(positions: Position[]): string | undefined {
  const days = new Set(
    positions.flatMap((position) =>
      position.kind === 'time'
        ? [position.effectiveAt.slice(0, 10), position.knownAt.slice(0, 10)]
        : [],
    ),
  );
  return days.size === 1 ? [...days][0] : undefined;
}
export function positionLabel(
  position: Position,
  dated = sharedUtcDay([position]) === undefined,
): string {
  if (position.kind === 'revision') return 'Revision ' + position.revision;
  const stamp = (instant: string) => instant.slice(dated ? 0 : 11, 19).replace('T', ' ');
  return 'T ' + stamp(position.effectiveAt) + ' · K ' + stamp(position.knownAt);
}

export function citation(view: View, id: string) {
  const source = view.sources.find((s) => s.id === id);
  if (!source) throw new Error('Unresolved story citation');
  const [heading, ...lines] = source.excerpt.split('\n');
  return {
    ...source,
    heading: heading?.replace(/^#+\s+/, '') || source.title,
    body: lines.join('\n').trim(),
  };
}
