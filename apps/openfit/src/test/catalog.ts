import type { Catalog, CatalogExercise } from "@/db/catalog/format";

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

/**
 * A made-up exercise named after its key, in the category "strength", with
 * nothing else unless given.
 */
export function createCatalogExercise(
	content: Partial<CatalogExercise> & { catalogKey: string },
): CatalogExercise {
	return {
		name: content.catalogKey,
		category: "strength",
		equipment: null,
		aliases: [],
		loadType: "external",
		trainingTypeOf: null,
		watch: null,
		primaryMuscles: [],
		secondaryMuscles: [],
		level: "beginner",
		force: null,
		mechanic: null,
		instructions: [],
		noInstructionsReason: null,
		unassistedVersion: null,
		...content,
	};
}
