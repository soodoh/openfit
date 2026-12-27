import { formatSetText } from "@/lib/exercise-metrics";
import type {
	ExerciseLastPerformance,
	LastPerformanceResponse,
	LastPerformanceSetDto,
	WorkoutSet,
	WorkoutSetGroup,
} from "@/lib/types";
import { SetGroupType, SetType } from "@/lib/types";

const UNKNOWN_EXERCISE = "Unknown exercise";

export type GroupExercise = {
	id: string;
	name: string;
	imageUrl: string | null | undefined;
};

export type SetGroupRow = {
	set: WorkoutSet;
	/** How many normal sets of its exercise the group has had, this one included. */
	setNumber: number;
	/** Counts every set of its exercise from 1, warmups included. */
	roundNumber: number;
	/** The set's index among its exercise's sets, from 0. */
	exerciseSetIndex: number;
	/** The set at the same index when the lifter last performed the exercise. */
	previousSet: LastPerformanceSetDto | undefined;
	/** Only in a superset, where the title alone does not name the exercise. */
	exerciseName: string | undefined;
};

export type SetGroupDescription = {
	title: string;
	/** The one rule for presenting the group as a superset. */
	isSuperset: boolean;
	/** The exercises the lifter can see, in the order the sets first use them. */
	exercises: GroupExercise[];
	/** The exercise every set uses; undefined if they differ or it is hidden. */
	replaceableExercise: GroupExercise | undefined;
	/**
	 * Every exercise that has one, in the same order. A hidden exercise's is
	 * listed only when it is the group's only exercise.
	 */
	lastPerformances: {
		exerciseId: string;
		exerciseName: string;
		performance: ExerciseLastPerformance;
	}[];
	rows: SetGroupRow[];
};

/**
 * Describes a set group for display. A set of another user's custom exercise
 * has an exercise id but no exercise record, so exercises are counted by id.
 */
export function describeSetGroup(
	{ type, sets }: Pick<WorkoutSetGroup, "type" | "sets">,
	lastPerformanceByExercise: LastPerformanceResponse = {},
): SetGroupDescription {
	const exerciseById = new Map<string, GroupExercise | null>();
	for (const set of sets) {
		if (!exerciseById.has(set.exerciseId)) {
			exerciseById.set(set.exerciseId, set.exercise);
		}
	}
	const exercises = [...exerciseById.values()].filter(
		(exercise) => exercise !== null,
	);
	const isSuperset = type === SetGroupType.SUPERSET || exerciseById.size > 1;
	return {
		title: formatTitle(exercises),
		isSuperset,
		exercises,
		replaceableExercise: exerciseById.size === 1 ? exercises[0] : undefined,
		lastPerformances: [...exerciseById].flatMap(([exerciseId, exercise]) => {
			const performance = lastPerformanceByExercise[exerciseId];
			const isListed = exercise !== null || exerciseById.size === 1;
			return isListed && performance?.sets.length
				? {
						exerciseId,
						exerciseName: exercise?.name ?? UNKNOWN_EXERCISE,
						performance,
					}
				: [];
		}),
		rows: numberRows(sets).map((row) => ({
			...row,
			previousSet:
				lastPerformanceByExercise[row.set.exerciseId]?.sets[
					row.exerciseSetIndex
				],
			exerciseName: isSuperset
				? (row.set.exercise?.name ?? UNKNOWN_EXERCISE)
				: undefined,
		})),
	};
}

function numberRows(
	sets: WorkoutSet[],
): Pick<
	SetGroupRow,
	"set" | "setNumber" | "roundNumber" | "exerciseSetIndex"
>[] {
	const countsByExercise = new Map<string, { all: number; normal: number }>();
	return sets.map((set) => {
		const before = countsByExercise.get(set.exerciseId) ?? {
			all: 0,
			normal: 0,
		};
		const counts = {
			all: before.all + 1,
			normal: before.normal + (set.type === SetType.NORMAL ? 1 : 0),
		};
		countsByExercise.set(set.exerciseId, counts);
		return {
			set,
			setNumber: counts.normal,
			roundNumber: counts.all,
			exerciseSetIndex: before.all,
		};
	});
}

function formatTitle(exercises: GroupExercise[]): string {
	if (exercises.length === 0) {
		return UNKNOWN_EXERCISE;
	}
	const named = exercises
		.slice(0, 2)
		.map(({ name }) => name)
		.join(" + ");
	return exercises.length > 2
		? `${named} + ${exercises.length - 2} more`
		: named;
}

/** A set's planned load for position choices, such as "185 lb × 5". */
export function formatSetSummary(
	set: WorkoutSet,
	exerciseName?: string,
): string {
	const loadType = set.exercise?.loadType;
	// External loads keep the shorter wording, which names no repetition unit.
	const load =
		loadType === "assisted" || loadType === "bodyweight"
			? formatSetText(
					{
						weight: set.weight,
						reps: set.reps,
						weightUnit: set.weightUnit.name,
						repetitionUnit: set.repetitionUnit.name,
					},
					loadType,
				)
			: `${set.weight} ${set.weightUnit.name} × ${set.reps}`;
	return exerciseName ? `${exerciseName} · ${load}` : load;
}
