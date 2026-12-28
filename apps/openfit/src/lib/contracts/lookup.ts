/** A piece of equipment, muscle, category or unit, as a response sends it. */
export function serializeLookup<T extends { retiredAt: Date | null }>({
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
export function serializeAdminLookup<
	T extends { catalogKey: string | null; retiredAt: Date | null },
>({ catalogKey, ...lookup }: T) {
	return {
		...serializeLookup(lookup),
		/** From the Exercise catalog, so it can't be renamed or deleted. */
		builtIn: catalogKey !== null,
	};
}
