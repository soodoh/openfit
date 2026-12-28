import { text } from "drizzle-orm/sqlite-core";

/**
 * The permanent identity of what the **Exercise catalog** ships: a lowercase
 * kebab-case slug, never changed once shipped. Null for everything else.
 */
export function catalogKey() {
	return text("catalog_key").unique();
}

/** Query options for a row sent to the browser, which doesn't get its key. */
export const withoutCatalogKey = { columns: { catalogKey: false } } as const;
