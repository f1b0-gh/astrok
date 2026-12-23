export function isAtkaTable(language: string | null | undefined): boolean {
  return language === 'atka-table';
}

/** Editing hints for the simple pipe-table profile. Only the native verifier can issue evidence. */
export interface MarkedTable {
  header: string;
  line: number;
  end: number;
}
export function inspectTables(source: string, markers: readonly MarkedTable[]) {
  const lines = source.split(/\r?\n/);
  const cases = new Map<string, number>();
  const diagnostics: { line: number; message: string }[] = [];
  const issue = (line: number, message: string) => diagnostics.push({ line, message });
  const cells = (row: string) =>
    row
      .trim()
      .slice(1, -1)
      .split(/(?<!\\)\|/)
      .map((s) => s.trim());
  for (const marker of markers) {
    try {
      const meta = JSON.parse(marker.header);
      if (
        typeof meta.operation !== 'string' ||
        !meta.operation ||
        typeof meta.category !== 'string' ||
        !meta.targets ||
        typeof meta.targets !== 'object' ||
        Array.isArray(meta.targets)
      )
        issue(marker.line, 'Missing operation, category or targets');
    } catch {
      issue(marker.line, 'Invalid Atka table JSON');
    }
    let at = marker.end;
    while (at < lines.length && !lines[at]?.trim()) at++;
    const cols = cells(lines[at] ?? '');
    const divider = cells(lines[at + 1] ?? '');
    if (
      cols[0] !== 'id' ||
      cols.length < 2 ||
      new Set(cols).size !== cols.length ||
      divider.length !== cols.length ||
      !divider.every((v) => /^:?-{3,}:?$/.test(v))
    ) {
      issue(at + 1, 'Expected an id column and matching table divider');
      continue;
    }
    at += 2;
    if (!lines[at]?.trim().startsWith('|')) issue(at + 1, 'Missing case rows');
    while (lines[at]?.trim().startsWith('|')) {
      const row = lines[at++]!.trim();
      const [id, ...values] = cells(row);
      if (!id || !row.endsWith('|') || values.length !== cols.length - 1) {
        issue(at, 'Malformed case row');
        continue;
      }
      if (cases.has(id))
        issue(at, 'Duplicate case ' + id + ' (first on line ' + cases.get(id) + ')');
      else cases.set(id, at);
      for (const [i, value] of values.entries())
        if (/^(input|expect)\//.test(cols[i + 1]!)) {
          try {
            JSON.parse(value.replaceAll('\\|', '|'));
          } catch {
            issue(at, 'Expected JSON in ' + cols[i + 1]);
          }
        }
    }
  }
  return { cases: [...cases].map(([id, line]) => ({ id, line })), diagnostics };
}
