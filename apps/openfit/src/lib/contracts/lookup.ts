/** The columns of a piece of equipment, muscle, category or unit that only the sync uses. */
type CatalogColumns = { catalogKey: string | null; retiredAt: Date | null };

/** A lookup as a response sends it: a flag in place of the catalog's columns. */
export function serializeLookup<T extends CatalogColumns>({
	catalogKey,
	retiredAt,
	...lookup
}: T) {
	return {
		...lookup,
		/** By the Exercise catalog: still named where it is used, but not offered. */
		retired: retiredAt !== null,
	};
}

/** The same in the admin list, which also says whose it is. */
export function serializeAdminLookup<T extends CatalogColumns>(row: T) {
	return {
		...serializeLookup(row),
		/** From the Exercise catalog, so it can't be renamed or deleted. */
		builtIn: row.catalogKey !== null,
	};
}
