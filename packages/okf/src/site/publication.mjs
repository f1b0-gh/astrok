import { scanBundle, resolveBundle } from '../okf/bundle.mjs';

/** @param {string} route @returns {boolean} */
export function isAppRoute(route) {
  if (typeof route !== 'string' || !route.startsWith('/') || /[\x00-\x20\x7f?#\\]|\/\//.test(route))
    return false;
  try {
    const decoded = decodeURIComponent(route);
    return (
      !/[\x00-\x1f\x7f?#\\]|\/\//.test(decoded) &&
      !decoded.endsWith('.md') &&
      !decoded.split('/').some((part) => part === '.' || part === '..')
    );
  } catch {
    return false;
  }
}

const defaultAsset = (path) => /\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(path);

/** Select a publication snapshot before resolving any public links.
 * @param {import('../types.js').PublicationOptions} [options]
 * @returns {Promise<import('../types.js').Bundle>}
 */
export async function readPublication({
  root = 'knowledge',
  includeDrafts = false,
  includeAsset = defaultAsset,
  appRoutes = [],
  policy,
} = {}) {
  if (typeof includeDrafts !== 'boolean') throw new TypeError('includeDrafts must be a boolean');
  if (typeof includeAsset !== 'function') throw new TypeError('includeAsset must be a function');
  if (!Array.isArray(appRoutes) || !appRoutes.every(isAppRoute))
    throw new TypeError('appRoutes must contain absolute application pathnames');
  const routes = new Set(appRoutes);
  const scan = await scanBundle(root);
  if (policy !== undefined && !scan.errors.length) {
    if (typeof policy !== 'function') throw new TypeError('policy must be a function');
    // Keep the validation hook independent of publication filters and callback mutations.
    const verdict = await policy(structuredClone(resolveBundle(scan, routes)));
    if (verdict === false) throw new Error('Publication policy rejected the bundle');
  }
  if (!includeDrafts) {
    scan.documents = scan.documents.filter((document) => {
      if (document.metadata.status !== 'draft') return true;
      scan.warnings.delete(document.path);
      return false;
    });
  }
  for (const file of scan.assets.keys()) {
    const include = includeAsset(file);
    if (typeof include !== 'boolean') throw new TypeError('includeAsset must return a boolean');
    if (!include) scan.assets.delete(file);
  }
  return resolveBundle(scan, routes);
}
