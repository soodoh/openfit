import type {
	RoutineDay as RoutineDayRow,
	Routine as RoutineRow,
} from "@/db/schema/routines";
import type { WorkoutSession as WorkoutSessionRow } from "@/db/schema/workouts";
import {
	serializeNestedRoutineDay,
	serializeRoutineDay,
	serializeRoutineDayDetail,
} from "@/lib/contracts/routine-day";
import {
	serializeSession,
	serializeSessionSummary,
} from "@/lib/contracts/session";
import { type LoadedSet, serializeSet } from "@/lib/contracts/set";
import {
	type LoadedSetGroup,
	serializeSetGroup,
} from "@/lib/contracts/set-group";
import type {
	AdminExerciseWithRelations,
	ExerciseWithImageUrl,
	Gym,
	RoutineDay,
	RoutineWithDays,
	WorkoutSession,
	WorkoutSessionSummary,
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

function createSessionRow(
	overrides: Partial<WorkoutSessionRow>,
): WorkoutSessionRow {
	return {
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
	};
}

/** Database row fields of a session, and overrides for each of its set groups. */
export type WorkoutSessionOverrides = Partial<WorkoutSessionRow> & {
	setGroups?: WorkoutSetGroupOverrides[];
};

/**
 * A full session as the server sends it. Its set groups belong to the session
 * and are numbered in the given order.
 */
export function createWorkoutSession({
	setGroups = [],
	...overrides
}: WorkoutSessionOverrides = {}): WorkoutSession {
	const session = createSessionRow(overrides);
	return serializeSession({
		...session,
		setGroups: setGroups.map((setGroup, order) =>
			createLoadedSetGroup({
				id: `${session.id}-set-group-${order + 1}`,
				userId: session.userId,
				sessionId: session.id,
				order,
				...setGroup,
			}),
		),
	});
}

/** A session summary as the server sends it; overrides are database row fields. */
export function createWorkoutSessionSummary(
	overrides: Partial<WorkoutSessionRow> = {},
): WorkoutSessionSummary {
	return serializeSessionSummary(createSessionRow(overrides));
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

/** Database row fields of a set group, and overrides for each of its sets. */
type WorkoutSetGroupOverrides = Partial<Omit<LoadedSetGroup, "sets">> & {
	sets?: WorkoutSetOverrides[];
};

function createLoadedSetGroup({
	sets = [],
	...overrides
}: WorkoutSetGroupOverrides): LoadedSetGroup {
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
	return {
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
	};
}

/**
 * A set group as the server sends it, in a session unless `routineDayId` is
 * given. Its sets belong to the group and are numbered in the given order.
 */
export function createWorkoutSetGroup(
	overrides: WorkoutSetGroupOverrides = {},
): WorkoutSetGroup {
	return serializeSetGroup(createLoadedSetGroup(overrides));
}

/** Database row fields of a routine day and its routine, and its weekdays. */
type RoutineDayOverrides = Partial<RoutineDayRow> & {
	weekdays?: number[];
	routine?: Partial<RoutineRow>;
};

function createRoutineRow(overrides: Partial<RoutineRow>): RoutineRow {
	return {
		id: "routine-1",
		userId: "user-1",
		name: "Strength",
		description: null,
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	};
}

function createLoadedRoutineDay({
	weekdays = [],
	routine,
	...day
}: RoutineDayOverrides) {
	const userId = day.userId ?? "user-1";
	const routineId = day.routineId ?? routine?.id ?? "routine-1";
	return {
		id: "routine-day-1",
		description: "Push Day",
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...day,
		userId,
		routineId,
		weekdays: weekdays.map((weekday) => ({ weekday })),
		routine: createRoutineRow({ ...routine, id: routineId, userId }),
	};
}

/** A routine day with its routine, as the server sends it without its plan. */
export function createRoutineDay(
	overrides: RoutineDayOverrides = {},
): RoutineDay {
	return serializeRoutineDay(createLoadedRoutineDay(overrides));
}

/** A routine day as the server nests it in its routine. */
export function createNestedRoutineDay(
	overrides: Omit<RoutineDayOverrides, "routine"> = {},
) {
	return serializeNestedRoutineDay(createLoadedRoutineDay(overrides));
}

/** A routine's day as the routines hooks return it, with parsed timestamps. */
export function createParsedRoutineDay(
	overrides: Omit<RoutineDayOverrides, "routine"> = {},
): RoutineWithDays["routineDays"][number] {
	const day = createNestedRoutineDay(overrides);
	return {
		...day,
		createdAt: new Date(day.createdAt),
		updatedAt: new Date(day.updatedAt),
	};
}

/**
 * A routine and its days as the routines hooks return them. The days belong to
 * the routine.
 */
export function createRoutineWithDays({
	routineDays = [],
	...overrides
}: Partial<RoutineRow> & {
	routineDays?: Omit<RoutineDayOverrides, "routine">[];
} = {}): RoutineWithDays {
	const routine = createRoutineRow(overrides);
	return {
		...routine,
		routineDays: routineDays.map((day, index) =>
			createParsedRoutineDay({
				id: `${routine.id}-day-${index + 1}`,
				...day,
				routineId: routine.id,
				userId: routine.userId,
			}),
		),
	};
}

/**
 * A routine day with its full plan, as the server sends it. Its set groups
 * belong to the day and are numbered in the given order.
 */
export function createRoutineDayDetail({
	setGroups = [],
	...overrides
}: RoutineDayOverrides & {
	setGroups?: WorkoutSetGroupOverrides[];
} = {}) {
	const day = createLoadedRoutineDay(overrides);
	return serializeRoutineDayDetail({
		...day,
		setGroups: setGroups.map((setGroup, order) =>
			createLoadedSetGroup({
				id: `${day.id}-set-group-${order + 1}`,
				userId: day.userId,
				routineDayId: day.id,
				order,
				...setGroup,
			}),
		),
	});
}
