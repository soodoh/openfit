import { isDeepStrictEqual } from "node:util";
import type {
	ExerciseForce,
	ExerciseLevel,
	ExerciseLoadType,
	ExerciseMechanic,
} from "@/db/schema/exercise-types";

/**
 * A **Built-in exercise** in the parts that an administrator's edits are kept
 * by: a sync takes over or leaves each one as a whole. Lookups and exercises
 * are named by `catalogKey`, because the id of a built-in lookup can change.
 *
 * Stored for every exercise as last synced. A new part has no such value yet and
 * counts as not edited, but a new field in an existing part would make that part
 * differ everywhere, so give it a part of its own or fill in the stored ones.
 */
export type ExerciseParts = {
	name: string;
	equipment: string | null;
	level: ExerciseLevel;
	instructions: string[];
	/** Sorted and without repeats, because the order is not an edit. */
	muscles: { primary: string[]; secondary: string[] };
	classification: {
		category: string;
		force: ExerciseForce | null;
		mechanic: ExerciseMechanic | null;
	};
	load: { loadType: ExerciseLoadType; unassistedVersion: string | null };
};

export type ExercisePart = keyof ExerciseParts;

/** Muscles in the form in which they are compared. */
export function muscleSet(keys: Iterable<string>): string[] {
	return [...new Set(keys)].sort();
}

/**
 * Compares an exercise with its last synced parts and with the catalog. The
 * `outdated` parts were not edited, and hold the catalog's value to take over;
 * `synced` is what to remember as last synced. An edited part keeps its last
 * synced value, also when the catalog has changed it since. A part that is
 * missing from `catalog` is left alone.
 */
export function compareParts(
	current: ExerciseParts,
	lastSynced: Partial<ExerciseParts>,
	catalog: Partial<ExerciseParts>,
): { outdated: Partial<ExerciseParts>; synced: Partial<ExerciseParts> } {
	const outdated: Partial<ExerciseParts> = {};
	const synced = { ...lastSynced };
	for (const part of Object.keys(catalog) as ExercisePart[]) {
		const isCurrent = isDeepStrictEqual(current[part], catalog[part]);
		const isEdited =
			lastSynced[part] !== undefined &&
			!isDeepStrictEqual(current[part], lastSynced[part]);
		if (isCurrent || !isEdited) {
			Object.assign(synced, { [part]: catalog[part] });
		}
		if (!isCurrent && !isEdited) {
			Object.assign(outdated, { [part]: catalog[part] });
		}
	}
	return { outdated, synced };
}
