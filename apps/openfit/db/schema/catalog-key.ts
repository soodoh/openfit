import { integer, text } from "drizzle-orm/sqlite-core";

/**
 * The permanent identity of what the **Exercise catalog** ships: a lowercase
 * kebab-case slug, never changed once shipped. Null for everything else.
 */
export function catalogKey() {
	return text("catalog_key").unique();
}

/** When a sync first found that the **Exercise catalog** had retired this row. */
export function retiredAt() {
	return integer("retired_at", { mode: "timestamp" });
}

/** Query options for a lookup sent to the browser, without what only the sync uses. */
export const withoutCatalogColumns = {
	columns: { catalogKey: false, retiredAt: false },
} as const;
