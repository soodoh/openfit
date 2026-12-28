/**
 * Where the files of `public/catalog-images/` are served. `vite.config.ts` sets
 * their cache header under the same address, which it can't import from here.
 * Imports nothing, so browser code can load it.
 */
export const CATALOG_IMAGE_URL_PREFIX = "/catalog-images/";
