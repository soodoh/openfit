import type { SetGroupWithRelations, SetWithRelations } from "@/lib/types";

export type GroupExercise = {
	id: string;
	name: string;
	imageUrl: string | null | undefined;
};

/** The group's exercises in the order its sets first use them. */
export function distinctGroupExercises(
	sets: SetWithRelations[],
): GroupExercise[] {
	const seen = new Set<string>();
	const ordered: GroupExercise[] = [];
	for (const set of sets) {
		if (set.exercise && !seen.has(set.exercise.id)) {
			seen.add(set.exercise.id);
			ordered.push(set.exercise);
		}
	}
	return ordered;
}

export function formatGroupTitle(exercises: GroupExercise[]): string {
	if (exercises.length === 0) {
		return "Unknown exercise";
	}
	if (exercises.length === 1) {
		return exercises[0].name;
	}
	if (exercises.length === 2) {
		return `${exercises[0].name} + ${exercises[1].name}`;
	}
	return `${exercises[0].name} + ${exercises[1].name} + ${exercises.length - 2} more`;
}

/** The group's name: its exercise, or its first exercises when it is a superset. */
export function getGroupTitle(setGroup: SetGroupWithRelations): string {
	return formatGroupTitle(distinctGroupExercises(setGroup.sets));
}

/** A set's planned load for position choices, such as "185 lb × 5". */
export function formatSetSummary(
	set: SetWithRelations,
	exerciseName?: string,
): string {
	const load = `${set.weight} ${set.weightUnit?.name ?? "lbs"} × ${set.reps}`;
	return exerciseName ? `${exerciseName} · ${load}` : load;
}
