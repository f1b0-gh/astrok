import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readBundle, parseSource } from '@astrokjs/okf';
import { KnowledgeGraph, projectGraph } from '@astrokjs/okf/graph';
import { SqliteKnowledgeIndex, serializeGraph } from '@astrokjs/okf/sqlite';
import { allowed, selectGamma, nativeEngine } from '@astrokjs/semantic/node';
import { createReader } from '@astrokjs/semantic';
import { binary, cut } from './editions.mjs';
const matrix = JSON.parse(
  await readFile(new URL('../fixtures/wire/gamma-matrix.json', import.meta.url)),
);
test('all 36 forward relations have a signed inverse', () => {
  let accepted = 0;
  for (const from of Object.keys(matrix))
    for (const to of Object.keys(matrix)) {
      ['near', 'leads_to', 'contains', 'expresses'].forEach((family, n) => {
        const actual = allowed(from, family, to);
        assert.equal(actual, matrix[from][to].includes(n));
        assert.equal(actual, matrix[to][from].includes(-n));
        if (actual) accepted++;
      });
    }
  assert.equal(accepted, 11);
});

test('inverse lookup keeps the original semantic edge, including its citations', async () => {
  const root = fileURLToPath(new URL('../../graph/knowledge/', import.meta.url));
  const graph = projectGraph(await readBundle(root));
  const selected = graph.edges.filter(
    (e) => e.origin === 'explicit' && e.source.startsWith('gamma34/'),
  );
  const gamma = selectGamma(
    graph,
    selected.map((e) => e.id),
  );
  assert.equal(gamma.length, 4);
  const edge = gamma.find((g) => g.relationId === 'semantic:contains');
  const structural = graph.edges.find(
    (e) => e.relation === 'structural:contains' && e.target === edge.target,
  );
  assert.throws(() => selectGamma(graph, [structural.id]));
  assert.throws(() => selectGamma(graph, [edge.edgeId, edge.edgeId]));
  const reader = createReader(nativeEngine(binary));
  const edition = { ...(await cut('r1')), gamma };
  const trace = await reader.walk(edition, {
    layer: 'gamma',
    start: edge.target,
    direction: 'in',
    relationId: edge.relationId,
  });
  const memory = await KnowledgeGraph.open(root);
  const sql = await SqliteKnowledgeIndex.fromBytes(await serializeGraph(graph));
  try {
    for (const index of [memory, sql]) {
      const incoming = index
        .neighbors(edge.target, { direction: 'in' })
        .items.filter((n) => n.label === 'part_of');
      assert.equal(incoming.length, 2);
      const proof = incoming.find((n) => n.edge.relation === edge.relationId);
      assert.deepEqual(trace.steps, [
        {
          from: edge.target,
          to: edge.source,
          label: proof.label,
          stType: -2,
          edgeId: proof.edge.id,
          sourceIds: proof.evidence.map((e) => e.id),
        },
      ]);
      assert.equal(
        index.path(edge.target, edge.source, { direction: 'in', relation: edge.relationId }).found,
        true,
      );
    }
  } finally {
    sql.close();
  }
});
test('mixed legacy graphs remain valid and only signed selections pass', () => {
  const docs = ['event', 'thing', 'concept'].map((kind, i) => {
    const relations = [
      ['b resembles similar', 'c advances leads_to', 'b includes contains', 'c shows expresses'],
      ['c resembles similar'],
      ['a advances leads_to'],
    ][i].map((line) => {
      const [target, relation, family] = line.split(' ');
      return '  - {target: ' + target + '.md, relation: ' + relation + ', family: ' + family + '}';
    });
    return parseSource(
      [
        '---',
        'type: Scene',
        'graph_model: gamma34/0.1',
        'graph_kind: ' + kind,
        'graph_relations:',
        ...relations,
        '---',
        '# Example',
      ].join('\n'),
      'abc'[i] + '.md',
    ).document;
  });
  const graph = projectGraph({ documents: docs, assets: new Map(), warnings: [], errors: [] });
  const edges = graph.edges.filter((e) => e.origin === 'explicit');
  assert.equal(edges.length, 6);
  for (const e of edges) {
    const read = () => selectGamma(graph, [e.id]);
    if (['semantic:includes', 'semantic:shows'].includes(e.relation))
      assert.equal(read().length, 1);
    else assert.throws(read);
  }
});
