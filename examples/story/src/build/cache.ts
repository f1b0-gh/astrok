import { parseEdition, type Edition } from '@astrokjs/semantic';
import type { ObservationRow } from '@astrokjs/semantic/sqlite';
import { digest } from './inventory.js';

// The ordinary read path receives an already approved, parsed edition.
export function directQuestions(edition: Edition, claimId: string): ObservationRow[] {
  const claim = edition.claims.find((c) => c.id === claimId);
  const rows: ObservationRow[] = [];
  if (!claim) return rows;
  const order = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  for (const gap of claim.gaps.toSorted(order)) {
    if (gap.state !== 'open') continue;
    for (const observation of gap.observations.toSorted(order)) {
      for (const role of ['wouldChallenge', 'wouldSupport'] as const) {
        for (const explanationId of observation[role].toSorted()) {
          rows.push({
            gapId: gap.id,
            observationId: observation.id,
            label: observation.label,
            ifObserved: observation.ifObserved,
            role,
            explanationId,
          });
        }
      }
    }
  }
  return rows;
}

type Adapter = typeof import('@astrokjs/semantic/sqlite');
interface Slot {
  busy: boolean;
  index?: { bytes: Uint8Array; checksum: string };
}
const reservation = 4 * 1024 * 1024;
const capacity = 8;

// An optional process-local experiment. No cache directories or durable files.
// Charge a full 4 MiB per slot through construction and the last active read.
export class QuestionCache {
  readonly #slots = new Map<string, Slot>();
  #writing = false;
  readonly #load: () => Promise<Adapter>;
  constructor(load: () => Promise<Adapter> = () => import('@astrokjs/semantic/sqlite')) {
    this.#load = load;
  }
  get usage() {
    return {
      slots: this.#slots.size,
      reservedBytes: this.#slots.size * reservation,
      busy: [...this.#slots.values()].filter((slot) => slot.busy).length,
    };
  }
  #acquire(key: string): Slot | undefined {
    const slot = this.#slots.get(key);
    if (slot?.busy) return;
    if (!slot) {
      if (this.#writing) return;
      if (this.#slots.size === capacity) {
        const idle = [...this.#slots].find(([, s]) => !s.busy);
        if (!idle) return;
        this.#slots.delete(idle[0]);
      }
      this.#writing = true;
    }
    const entry = slot ?? { busy: true };
    entry.busy = true;
    this.#slots.delete(key);
    this.#slots.set(key, entry);
    return entry;
  }
  async questions(input: Edition, claimId: string): Promise<ObservationRow[]> {
    const edition = parseEdition(input);
    const hash = digest(JSON.stringify(edition));
    const slot = this.#acquire(hash);
    if (!slot) return directQuestions(edition, claimId);
    const writer = !slot.index;
    try {
      const adapter = await this.#load();
      if (!slot.index) {
        const bytes = await adapter.buildIndex(edition, hash);
        if (bytes.buffer.byteLength > reservation) throw new Error('Index capacity exceeded');
        slot.index = { bytes, checksum: digest(bytes) };
      }
      const { bytes, checksum } = slot.index;
      if (digest(bytes) !== checksum) throw new Error('Stale index');
      return await adapter.openQuestions(bytes, hash, claimId);
    } catch {
      this.#slots.delete(hash);
      return directQuestions(edition, claimId);
    } finally {
      if (writer) this.#writing = false;
      slot.busy = false;
    }
  }
}
