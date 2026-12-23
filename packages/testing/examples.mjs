import { createHash } from 'node:crypto';
import { isDeepStrictEqual as same } from 'node:util';

export const ATKA_NATIVE_PROFILE = 'atka-native/1';
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
function check(ok, where) {
  if (!ok) throw Error('Atka evidence mismatch at ' + where);
}

// The portable subset used here has ASCII field names and JSON values with
// safe integer numbers. Match Atka's sorted, compact encoding for those values.
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value !== null && typeof value === 'object') {
    check(Object.getPrototypeOf(value) === Object.prototype, 'JSON object');
    const pairs = Object.keys(value)
      .sort()
      .map((key) => {
        check(/^[\x20-\x7e]+$/.test(key), 'field name');
        return JSON.stringify(key) + ':' + canonical(value[key]);
      });
    return '{' + pairs.join(',') + '}';
  }
  check(
    value === null ||
      typeof value === 'boolean' ||
      typeof value === 'string' ||
      Number.isSafeInteger(value),
    'JSON value',
  );
  return JSON.stringify(value);
}
const digest = (v) => hash(canonical(v));
function inventory(files, names) {
  return Object.fromEntries(
    names.map((name) => {
      check(Object.hasOwn(files, name), name);
      return [name, hash(files[name])];
    }),
  );
}

export function reviewWebExamples({ lock, documents, declarations, files, cases }) {
  check(Array.isArray(cases) && cases.length > 0 && cases.length <= 256, 'case count');
  const spec = digest(inventory(documents, Object.keys(documents)));
  check(
    lock?.format === 1 &&
      lock.spec_digest === spec &&
      declarations.format === 1 &&
      lock.bindings_digest === digest(declarations),
    'baseline',
  );
  const expected = new Map();
  const coverage = {};
  const rows = cases.map(({ id, line, source, binding, input, expect }) => {
    const target = 'web';
    check(
      typeof id === 'string' &&
        id.length > 0 &&
        !expected.has(id) &&
        Number.isSafeInteger(line) &&
        line > 0 &&
        Object.hasOwn(documents, source) &&
        Object.hasOwn(declarations.bindings, binding),
      id,
    );
    const driver = declarations.bindings[binding];
    check(driver.target === target && Array.isArray(driver.files), id);
    const artifacts = inventory(files, [driver.module, ...driver.files]);
    const artifact = digest(artifacts);
    const pin = digest({ id, line, source, binding, input, expect, target });
    coverage[id + ':web'] = pin;
    expected.set(
      id,
      structuredClone({
        line,
        source,
        target,
        binding,
        expected: expect,
        observed: expect,
        status: 'passed',
        spec_digest: spec,
        binding_digest: digest(driver),
        artifact_digest: artifact,
        files_sha256: artifacts,
      }),
    );
    return { id, line, binding, artifact, digest: pin };
  });
  check(same(lock.coverage, coverage), 'case coverage');
  const receipt = {
    profile: ATKA_NATIVE_PROFILE,
    spec,
    bindings: lock.bindings_digest,
    cases: rows,
  };
  return {
    accept(report) {
      check(
        report?.format === 1 &&
          report.verifier_profile === ATKA_NATIVE_PROFILE &&
          report.target === 'web' &&
          report.status === 'passed' &&
          report.spec_digest === spec &&
          Array.isArray(report.results) &&
          report.results.length === rows.length,
        'report',
      );
      const remaining = new Map(expected);
      for (const result of report.results) {
        const match = remaining.get(result?.id);
        check(
          match && Object.entries(match).every(([key, value]) => same(value, result[key])),
          result?.id,
        );
        remaining.delete(result.id);
      }
      // Never publish the report, its arbitrary values, private paths or diagnostics.
      return structuredClone(receipt);
    },
    current: (record) => same(receipt, record),
  };
}
