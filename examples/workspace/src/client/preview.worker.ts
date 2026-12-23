import { taskHandler } from '@astrokjs/worker';
import { inspectTables, isAtkaTable } from '@astrokjs/worker/spec';
import { fromMarkdown } from 'mdast-util-from-markdown';
import { toString } from 'mdast-util-to-string';
import { preview } from './preview';

const handle = taskHandler(preview, (source) => {
  const tree = fromMarkdown(source);
  const markers = tree.children.flatMap((n) =>
    n.type === 'code' && isAtkaTable(n.lang) && n.position
      ? [{ header: n.value, line: n.position.start.line, end: n.position.end.line }]
      : [],
  );
  const { cases, diagnostics } = inspectTables(source, markers);
  const output = tree.children
    .filter((n) => n.type === 'paragraph' || n.type === 'heading')
    .map((n) => toString(n, { includeHtml: false }))
    .join('\n');
  return [
    output,
    ...(markers.length
      ? [
          'Provisional example checks · ' + cases.length + ' cases',
          ...diagnostics.map((d) => 'Line ' + d.line + ' · ' + d.message),
        ]
      : []),
  ].join('\n');
});
self.onmessage = async ({ data }) => self.postMessage(await handle(data));
