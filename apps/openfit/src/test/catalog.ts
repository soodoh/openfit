import type { Catalog } from "@/db/catalog/format";

/** A made-up Exercise catalog that has only what is given. */
export function createCatalog(content: Partial<Catalog> = {}): Catalog {
	return {
		version: "1.0.0",
		equipment: [],
		muscleGroups: [],
		categories: [],
		repetitionUnits: [],
		weightUnits: [],
		exercises: [],
		...content,
	};
}
