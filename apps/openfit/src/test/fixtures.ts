import type { useAuth } from "@/components/providers/AuthProvider";
import type { Exercise as ExerciseRow } from "@/db/schema/exercises";
import type {
	RoutineDay as RoutineDayRow,
	Routine as RoutineRow,
} from "@/db/schema/routines";
import type { WorkoutSession as WorkoutSessionRow } from "@/db/schema/workouts";
import {
	type LoadedAdminExercise,
	type LoadedLink,
	type LoadedLinks,
	serializeAdminExercise,
	serializeExerciseDetail,
	serializeExerciseSummary,
} from "@/lib/contracts/exercise";
import { serializeRoutine } from "@/lib/contracts/routine";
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
	AdminExercise,
	ExerciseDetail,
	ExerciseSummary,
	Gym,
	Routine,
	RoutineDay,
	UserProfileWithDefaults,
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

type AuthState = ReturnType<typeof useAuth>;

/** What `useAuth` gives a guest once the session check has answered. */
export function createAuthState(overrides: Partial<AuthState> = {}): AuthState {
	return {
		isAuthenticated: false,
		isLoading: false,
		sessionCheckFailed: false,
		sessionCheckRetrying: false,
		retrySessionCheck: async () => {},
		...overrides,
	};
}

/** The signed-in user's profile, with no default gym or units chosen. */
export function createUserProfile(
	overrides: Partial<UserProfileWithDefaults> = {},
): UserProfileWithDefaults {
	return {
		id: "profile-1",
		userId: "user-1",
		role: "USER",
		theme: "system",
		defaultRepetitionUnitId: null,
		defaultWeightUnitId: null,
		defaultGymId: null,
		bodyWeight: null,
		bodyWeightUnit: null,
		defaultRepetitionUnit: null,
		defaultWeightUnit: null,
		defaultGym: null,
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	};
}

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

function createExerciseRow(overrides: Partial<ExerciseRow> = {}): ExerciseRow {
	return {
		id: "exercise-1",
		name: "Bench Press",
		catalogKey: null,
		equipmentId: null,
		force: null,
		level: "beginner",
		mechanic: null,
		loadType: "external",
		categoryId: "category-1",
		createdByUserId: null,
		archivedAt: null,
		retiredAt: null,
		unassistedVersionId: null,
		createdAt: FIXTURE_DATE,
		updatedAt: FIXTURE_DATE,
		...overrides,
	};
}

type LinkOverride = Pick<LoadedLink, "id" | "name"> & Partial<LoadedLink>;

/** Database row fields of an exercise, with its muscles, instructions and links. */
type ExerciseOverrides = Partial<ExerciseRow> & {
	/** Also the stored link, unless that is given. */
	unassistedVersion?: LinkOverride;
	assistedVersions?: LinkOverride[];
	storedUnassistedVersion?: LinkOverride | null;
	primaryMuscleIds?: string[];
	secondaryMuscleIds?: string[];
	instructions?: string[];
};

/** Its category, equipment and muscles are named after their ids. */
function createLoadedExercise({
	primaryMuscleIds = [],
	secondaryMuscleIds = [],
	instructions = [],
	imageUrls = [],
	unassistedVersion,
	assistedVersions = [],
	storedUnassistedVersion = unassistedVersion,
	...overrides
}: ExerciseOverrides & { imageUrls?: string[] }): LoadedAdminExercise &
	LoadedLinks {
	const row = createExerciseRow(overrides);
	const named = (id: string) => ({ id, name: id });
	const toMuscle = (id: string) => ({
		muscleGroupId: id,
		muscleGroup: named(id),
	});
	const toLink = (link: LinkOverride) => ({
		archivedAt: null,
		retiredAt: null,
		...link,
	});
	return {
		...row,
		unassistedVersion: unassistedVersion ? toLink(unassistedVersion) : null,
		assistedVersions: assistedVersions.map(toLink),
		storedUnassistedVersion: storedUnassistedVersion
			? toLink(storedUnassistedVersion)
			: null,
		equipment: row.equipmentId ? named(row.equipmentId) : null,
		category: named(row.categoryId),
		primaryMuscles: primaryMuscleIds.map(toMuscle),
		secondaryMuscles: secondaryMuscleIds.map(toMuscle),
		instructions: instructions.map((instruction) => ({ instruction })),
		imageUrls,
	};
}

/** An exercise as the server sends it in a list. */
export function createExerciseSummary({
	imageUrl = null,
	...overrides
}: ExerciseOverrides & { imageUrl?: string | null } = {}): ExerciseSummary {
	return serializeExerciseSummary({
		...createLoadedExercise(overrides),
		imageUrl,
	});
}

/**
 * A single exercise as the server sends it, in full. Its thumbnail is the first
 * image, as an upload is, unless one is given.
 */
export function createExerciseDetail({
	imageUrl,
	...overrides
}: ExerciseOverrides & {
	imageUrls?: string[];
	imageUrl?: string | null;
} = {}): ExerciseDetail {
	const exercise = createLoadedExercise(overrides);
	return serializeExerciseDetail({
		...exercise,
		imageUrl: imageUrl === undefined ? exercise.imageUrls[0] : imageUrl,
	});
}

/** A shared exercise as the server sends it in the admin list. */
export function createAdminExercise(
	overrides: ExerciseOverrides & { imageUrls?: string[] } = {},
): AdminExercise {
	return serializeAdminExercise(createLoadedExercise(overrides));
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
		bodyWeight: null,
		bodyWeightUnit: null,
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
						...createExerciseRow(),
						imageUrl: null,
						...exercise,
						id: exerciseId,
					},
		repetitionUnit: {
			name: REPETITION_UNIT.repetitions,
			catalogKey: null,
			retiredAt: null,
			createdAt: FIXTURE_DATE,
			...repetitionUnit,
			id: repetitionUnitId,
		},
		weightUnit: {
			name: WEIGHT_UNIT.lb,
			catalogKey: null,
			retiredAt: null,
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

/**
 * A routine with its days, as the server sends it; overrides are database row
 * fields. The days belong to the routine.
 */
export function createRoutine({
	routineDays = [],
	...overrides
}: Partial<RoutineRow> & {
	routineDays?: Omit<RoutineDayOverrides, "routine">[];
} = {}): Routine {
	const routine = createRoutineRow(overrides);
	return serializeRoutine({
		...routine,
		routineDays: routineDays.map((day, index) =>
			createLoadedRoutineDay({
				id: `${routine.id}-day-${index + 1}`,
				...day,
				routineId: routine.id,
				userId: routine.userId,
			}),
		),
	});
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
