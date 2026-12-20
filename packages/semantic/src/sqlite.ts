import { createHash } from 'node:crypto';
import { WasmDatabase } from '@astrokjs/okf/sqlite';
import { z } from 'zod';
import { id, parseEdition, type Edition } from './schema.js';

export const indexBytes = 4 * 1024 * 1024;
const pageBytes = 4096;
const schema = `
 PRAGMA user_version=1;
 CREATE TABLE edition (
   singleton INTEGER PRIMARY KEY CHECK(singleton=1), edition_id TEXT NOT NULL, input_digest TEXT NOT NULL
 ) STRICT, WITHOUT ROWID;
 CREATE TABLE source (
   id TEXT PRIMARY KEY, document_id TEXT NOT NULL, fragment TEXT NOT NULL, digest TEXT NOT NULL
 ) STRICT, WITHOUT ROWID;
 CREATE TABLE claim (
   id TEXT PRIMARY KEY, value TEXT NOT NULL, source_id TEXT NOT NULL REFERENCES source(id)
 ) STRICT, WITHOUT ROWID;
 CREATE TABLE gap (
   id TEXT PRIMARY KEY, claim_id TEXT NOT NULL REFERENCES claim(id),
   state TEXT NOT NULL CHECK(state IN ('open','resolved')), question TEXT NOT NULL
 ) STRICT, WITHOUT ROWID;
 CREATE INDEX gap_lookup ON gap(claim_id,state,id);
 CREATE TABLE explanation (
   gap_id TEXT REFERENCES gap(id), id TEXT, text TEXT NOT NULL, PRIMARY KEY(gap_id,id)
 ) STRICT, WITHOUT ROWID;
 CREATE TABLE citation (
   gap_id TEXT, explanation_id TEXT, source_id TEXT REFERENCES source(id),
   role TEXT CHECK(role IN ('support','challenge')), PRIMARY KEY(gap_id,explanation_id,source_id,role),
   FOREIGN KEY(gap_id,explanation_id) REFERENCES explanation(gap_id,id)
 ) STRICT, WITHOUT ROWID;
 CREATE TABLE observation (
   gap_id TEXT REFERENCES gap(id), id TEXT, label TEXT NOT NULL, condition TEXT NOT NULL,
   PRIMARY KEY(gap_id,id)
 ) STRICT, WITHOUT ROWID;
 CREATE TABLE implication (
   gap_id TEXT, observation_id TEXT, explanation_id TEXT,
   role TEXT CHECK(role IN ('wouldSupport','wouldChallenge')),
   PRIMARY KEY(gap_id,observation_id,explanation_id,role),
   FOREIGN KEY(gap_id,observation_id) REFERENCES observation(gap_id,id),
   FOREIGN KEY(gap_id,explanation_id) REFERENCES explanation(gap_id,id)
 ) STRICT, WITHOUT ROWID;`;

const row = z.strictObject({
  gapId: id,
  observationId: id,
  label: z.string(),
  ifObserved: z.string(),
  role: z.enum(['wouldSupport', 'wouldChallenge']),
  explanationId: id,
});
export type ObservationRow = z.output<typeof row>;

function ordered<T extends { id: string }>(records: T[]): T[] {
  return records.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function store(db: WasmDatabase, edition: Edition, digest: string) {
  db.exec(schema);
  db.prepare('INSERT INTO edition VALUES(1,?,?)').run(edition.editionId, digest);
  const source = db.prepare('INSERT INTO source VALUES(?,?,?,?)');
  const claim = db.prepare('INSERT INTO claim VALUES(?,?,?)');
  const gap = db.prepare('INSERT INTO gap VALUES(?,?,?,?)');
  const explanation = db.prepare('INSERT INTO explanation VALUES(?,?,?)');
  const citation = db.prepare('INSERT INTO citation VALUES(?,?,?,?)');
  const observation = db.prepare('INSERT INTO observation VALUES(?,?,?,?)');
  const implication = db.prepare('INSERT INTO implication VALUES(?,?,?,?)');
  for (const s of ordered(edition.sources)) source.run(s.id, s.documentId, s.fragment, s.digest);
  for (const c of ordered(edition.claims)) {
    claim.run(c.id, c.value, c.sourceId);
    for (const g of ordered(c.gaps)) {
      gap.run(g.id, c.id, g.state, g.question);
      for (const e of ordered(g.explanations)) {
        explanation.run(g.id, e.id, e.text);
        for (const role of ['support', 'challenge'] as const) {
          for (const ref of e[role].toSorted()) citation.run(g.id, e.id, ref, role);
        }
      }
      for (const o of ordered(g.observations)) {
        observation.run(g.id, o.id, o.label, o.ifObserved);
        for (const role of ['wouldSupport', 'wouldChallenge'] as const) {
          for (const ref of o[role].toSorted()) implication.run(g.id, o.id, ref, role);
        }
      }
    }
  }
}

function check(db: WasmDatabase, digest: string) {
  if (
    db.prepare('PRAGMA user_version').get()?.user_version !== 1 ||
    db.prepare('PRAGMA page_size').get()?.page_size !== pageBytes ||
    db.prepare('PRAGMA integrity_check(1)').get()?.integrity_check !== 'ok' ||
    db.prepare('PRAGMA foreign_key_check').get() ||
    db.prepare('SELECT input_digest FROM edition WHERE singleton=1').get()?.input_digest !== digest
  )
    throw new Error('Invalid story index');
}

async function reopen(index: Uint8Array, digest: string): Promise<WasmDatabase> {
  if (index.length > indexBytes || index.length % pageBytes || !/^[a-f0-9]{64}$/.test(digest))
    throw new Error('Invalid story index');
  const db = await WasmDatabase.open(index);
  try {
    db.exec('PRAGMA trusted_schema=OFF; PRAGMA query_only=ON');
    check(db, digest);
    if (db.prepare('PRAGMA page_count').get()?.page_count !== index.length / pageBytes)
      throw new Error('Invalid story index length');
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}

/** Build only from validated story.json. The caller owns approval and cache integrity. */
export async function buildIndex(input: Edition, digest: string): Promise<Uint8Array> {
  const edition = parseEdition(input);
  const encoded = JSON.stringify(edition);
  if (createHash('sha256').update(encoded).digest('hex') !== digest)
    throw new Error('Mismatched edition digest');
  const db = await WasmDatabase.open();
  let bytes: Uint8Array;
  try {
    db.exec('PRAGMA page_size=4096; PRAGMA max_page_count=1024; BEGIN IMMEDIATE');
    store(db, edition, digest);
    check(db, digest);
    db.exec('COMMIT');
    bytes = db.serialize();
  } finally {
    // Closing rolls back an unfinished transaction, including SQLITE_FULL.
    db.close();
  }
  (await reopen(bytes, digest)).close();
  return bytes;
}

export async function openQuestions(
  index: Uint8Array,
  digest: string,
  claimId: string,
): Promise<ObservationRow[]> {
  id.parse(claimId);
  const db = await reopen(index, digest);
  try {
    return db
      .prepare(
        `
     SELECT g.id AS gapId, o.id AS observationId, o.label, o.condition AS ifObserved,
            i.role, i.explanation_id AS explanationId
     FROM gap g JOIN observation o ON o.gap_id=g.id
     JOIN implication i ON i.gap_id=g.id AND i.observation_id=o.id
     WHERE g.state='open' AND g.claim_id=?
     ORDER BY g.id,o.id,i.role,i.explanation_id
   `,
      )
      .all(claimId)
      .map((value) => row.parse(value));
  } finally {
    db.close();
  }
}
