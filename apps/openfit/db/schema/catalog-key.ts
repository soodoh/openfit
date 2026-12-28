import { text } from "drizzle-orm/sqlite-core";

/**
 * The permanent identity of what the **Exercise catalog** ships: a lowercase
 * kebab-case slug, never changed once shipped. Null for everything else.
 */
export function catalogKey() {
	return text("catalog_key").unique();
}
