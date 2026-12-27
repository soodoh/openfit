import type { ExerciseLoadType } from "@/db/schema/exercises";

export const LOAD_TYPE_OPTIONS: Array<{ id: ExerciseLoadType; name: string }> =
	[
		{ id: "external", name: "External load" },
		{ id: "assisted", name: "Assisted" },
	];

/** What to log for a load type whose weight isn't the weight lifted. */
export function loadTypeHint(loadType: ExerciseLoadType): string | undefined {
	return loadType === "assisted"
		? "Log the assistance as the weight. Less is better, and it adds no volume."
		: undefined;
}

/** Capitalize each word of a lookup name such as "lower back" or "e-z curl bar". */
export function formatDisplayName(value: string): string {
	return value
		.split(" ")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}
