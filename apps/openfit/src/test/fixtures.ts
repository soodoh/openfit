import type {
	AdminExerciseWithRelations,
	ExerciseWithImageUrl,
	Gym,
	WorkoutSessionWithData,
} from "@/lib/types";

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
