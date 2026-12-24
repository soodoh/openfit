import type { WorkoutSession } from "@/db/schema/workouts";
import { serializeSessionSummary } from "@/lib/contracts/session";
import { type LoadedSet, serializeSet } from "@/lib/contracts/set";
import {
	type LoadedSetGroup,
	serializeSetGroup,
} from "@/lib/contracts/set-group";
import type {
	AdminExerciseWithRelations,
	ExerciseWithImageUrl,
	Gym,
	WorkoutSessionSummary,
	WorkoutSessionWithData,
	WorkoutSet,
	WorkoutSetGroup,
} from "@/lib/types";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";

/**
 * Builders for complete domain objects in tests. Pass only the fields a test
 * cares about; everything else gets a stable default.
 */

const FIXTURE_DATE = new Date("2026-01-01T00:00:00.000Z");

/** The shape of `T` after a JSON round-trip: top-level `Date` fields become ISO strings. */
export type Jsonified<T> = {
	[K in keyof T]: T[K] extends Date ? string : T[K];
};

export function createGym(overrides: Partial<Gym> = {}): Gym {
	return {
		id: "gym-1",
		userId: "user-1",
		name: "Home Gym",
		equipmentIds: [],
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	};
}

export function createExercise(
	overrides: Partial<ExerciseWithImageUrl> = {},
): ExerciseWithImageUrl {
	return {
		id: "exercise-1",
		name: "Bench Press",
		categoryId: "category-1",
		equipmentId: null,
		level: "beginner",
		force: null,
		mechanic: null,
		imageUrl: null,
		archivedAt: null,
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	};
}

export function createAdminExercise(
	overrides: Partial<AdminExerciseWithRelations> = {},
): AdminExerciseWithRelations {
	return {
		id: "exercise-1",
		name: "Bench Press",
		level: "beginner",
		categoryId: "category-1",
		primaryMuscleIds: [],
		secondaryMuscleIds: [],
		instructions: [],
		imageUrls: [],
		archived: false,
		equipment: null,
		category: null,
		primaryMuscles: [],
		secondaryMuscles: [],
		...overrides,
	};
}

export function createWorkoutSession(
	overrides: Partial<WorkoutSessionWithData> = {},
): WorkoutSessionWithData {
	return {
		id: "session-1",
		userId: "user-1",
		name: "Workout",
		notes: null,
		impression: null,
		startTime: FIXTURE_DATE,
		endTime: null,
		templateId: null,
		setGroups: [],
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	};
}

/** A session summary as the server sends it; overrides are database row fields. */
export function createWorkoutSessionSummary(
	overrides: Partial<WorkoutSession> = {},
): WorkoutSessionSummary {
	return serializeSessionSummary({
		id: "session-1",
		userId: "user-1",
		name: "Workout",
		notes: "",
		impression: null,
		startTime: FIXTURE_DATE,
		endTime: null,
		templateId: null,
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	});
}

type LoadedSetRelations = Pick<
	LoadedSet,
	"exercise" | "repetitionUnit" | "weightUnit"
>;

/** Database row fields of a set; an exercise or unit can be given in part. */
export type WorkoutSetOverrides = Partial<
	Omit<LoadedSet, keyof LoadedSetRelations>
> & {
	/** `null` for an exercise the user may not see. */
	exercise?: Partial<NonNullable<LoadedSet["exercise"]>> | null;
	repetitionUnit?: Partial<LoadedSet["repetitionUnit"]>;
	weightUnit?: Partial<LoadedSet["weightUnit"]>;
};

function createLoadedSet({
	exercise,
	repetitionUnit,
	weightUnit,
	...set
}: WorkoutSetOverrides): LoadedSet {
	// Each id is the same on the set and on the row it refers to.
	const exerciseId = set.exerciseId ?? exercise?.id ?? "exercise-1";
	const repetitionUnitId = set.repetitionUnitId ?? repetitionUnit?.id ?? "reps";
	const weightUnitId = set.weightUnitId ?? weightUnit?.id ?? "lb";
	return {
		id: "set-1",
		userId: "user-1",
		setGroupId: "set-group-1",
		type: "NORMAL",
		order: 0,
		reps: 8,
		weight: 135,
		restTime: 90,
		rpe: null,
		completed: false,
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...set,
		exerciseId,
		repetitionUnitId,
		weightUnitId,
		exercise:
			exercise === null
				? null
				: {
						name: "Bench Press",
						equipmentId: null,
						force: null,
						level: "beginner",
						mechanic: null,
						categoryId: "category-1",
						createdByUserId: null,
						archivedAt: null,
						createdAt: FIXTURE_DATE,
						updatedAt: FIXTURE_DATE,
						imageUrl: null,
						...exercise,
						id: exerciseId,
					},
		repetitionUnit: {
			name: REPETITION_UNIT.repetitions,
			createdAt: FIXTURE_DATE,
			...repetitionUnit,
			id: repetitionUnitId,
		},
		weightUnit: {
			name: WEIGHT_UNIT.lb,
			createdAt: FIXTURE_DATE,
			...weightUnit,
			id: weightUnitId,
		},
	};
}

/** A set as the server sends it. */
export function createWorkoutSet(
	overrides: WorkoutSetOverrides = {},
): WorkoutSet {
	return serializeSet(createLoadedSet(overrides));
}

/**
 * A set group as the server sends it, in a session unless `routineDayId` is
 * given. Its sets belong to the group and are numbered in the given order.
 */
export function createWorkoutSetGroup({
	sets = [],
	...overrides
}: Partial<Omit<LoadedSetGroup, "sets">> & {
	sets?: WorkoutSetOverrides[];
} = {}): WorkoutSetGroup {
	const group = {
		id: "set-group-1",
		userId: "user-1",
		routineDayId: null,
		sessionId: overrides.routineDayId ? null : "session-1",
		type: "NORMAL" as const,
		order: 0,
		comment: null,
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	};
	return serializeSetGroup({
		...group,
		sets: sets.map((set, order) =>
			createLoadedSet({
				id: `${group.id}-set-${order + 1}`,
				userId: group.userId,
				setGroupId: group.id,
				order,
				...set,
			}),
		),
	});
}
