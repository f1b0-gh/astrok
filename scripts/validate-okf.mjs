#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { readPublication } from '@astrokjs/okf/site';
import { readBundle } from '@astrokjs/okf';

try {
  const { values, positionals } = parseArgs({
    options: { strict: { type: 'boolean' }, 'app-route': { type: 'string', multiple: true } },
    allowPositionals: true,
  });
  if (positionals.length > 1 || (values['app-route'] && !values.strict))
    throw new Error('Usage: validate-okf.mjs [root] [--strict [--app-route /path/]]');
  const root = positionals[0] ?? 'knowledge';
  const bundle = values.strict
    ? await readPublication({ root, appRoutes: values['app-route'] })
    : await readBundle(root);
  // Strict links are an Astrok publication policy, not minimum OKF conformance.
  const linkErrors = values.strict
    ? bundle.documents.flatMap((document) =>
        document.links
          .filter((link) => link.warning)
          .map((link) => `${document.path}:${link.line}: ${link.warning}`),
      )
    : [];
  for (const warning of bundle.warnings) console.warn(`WARN ${warning}`);
  for (const error of [...bundle.errors, ...linkErrors]) console.error(`ERROR ${error}`);
  const errors = bundle.errors.length + linkErrors.length;
  console.log(
    `OKF validation: ${bundle.documents.length} Markdown files, ${errors} errors, ${bundle.warnings.length} warnings.`,
  );
  if (errors) process.exitCode = 1;
} catch (error) {
  console.error(`Cannot validate bundle: ${error.message}`);
  process.exitCode = 2;
}
