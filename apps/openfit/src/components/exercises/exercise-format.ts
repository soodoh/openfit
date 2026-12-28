import {
	type ExerciseLoadType,
	ExerciseLoadTypeEnum,
} from "@/db/schema/exercise-types";

const LOAD_TYPES: Record<ExerciseLoadType, { name: string; hint?: string }> = {
	external: { name: "External load" },
	assisted: {
		name: "Assisted",
		hint: "Log the assistance as the weight. Less is better. Volume counts your body weight minus the assistance.",
	},
	bodyweight: {
		name: "Bodyweight",
		hint: "Log only the weight you add, or 0 for none. Volume also counts your full body weight, so it suits exercises such as pull-ups and dips.",
	},
};

export const LOAD_TYPE_OPTIONS = Object.values(ExerciseLoadTypeEnum).map(
	(id) => ({ id, name: LOAD_TYPES[id].name }),
);

/** What to log for a load type whose weight isn't the weight lifted. */
export function loadTypeHint(loadType: ExerciseLoadType): string | undefined {
	return LOAD_TYPES[loadType].hint;
}

/** Capitalize each word of a lookup name such as "lower back" or "e-z curl bar". */
export function formatDisplayName(value: string): string {
	return value
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}
