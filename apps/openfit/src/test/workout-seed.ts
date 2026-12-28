import { schema } from "@/db/schema";
import type {
	ExerciseForce,
	ExerciseLevel,
	ExerciseLoadType,
	ExerciseMechanic,
} from "@/db/schema/exercises";
import type { Role } from "@/db/schema/user-data";
import type { BodyWeight } from "@/lib/body-weight";
import {
	REPETITION_UNIT,
	REPETITION_UNITS,
	type SeededRepetitionUnitName,
	type SeededWeightUnitName,
	WEIGHT_UNIT,
	WEIGHT_UNITS,
} from "@/lib/units";
import type { TestDatabase } from "@/test/test-db";

type Db = TestDatabase["db"];
type SetType = (typeof schema.workoutSets.$inferSelect)["type"];
type SetGroupType = (typeof schema.workoutSetGroups.$inferSelect)["type"];

export type SeedWeightUnit = SeededWeightUnitName;
export type SeedRepetitionUnit = SeededRepetitionUnitName;

export type SeedSet = {
	/** Derived from the group's id and `order` by default. */
	id?: string;
	exerciseId: string;
	order: number;
	type?: SetType;
	reps?: number;
	weight?: number;
	restTime?: number;
	rpe?: number | null;
	completed?: boolean;
	/** Seeded weight unit name; `"kg"` by default. */
	weightUnit?: SeedWeightUnit;
	/** Seeded repetition unit name; `"Repetitions"` by default. */
	repetitionUnit?: SeedRepetitionUnit;
};

export type SeedPlanGroup = {
	/** Derived from the owner's id and `order` by default. */
	id?: string;
	order: number;
	type?: SetGroupType;
	comment?: string | null;
	sets: SeedSet[];
};

/** The session or routine day that seeded set groups belong to, and its user. */
export type SeedPlanOwner = { userId: string } & (
	| { sessionId: string }
	| { routineDayId: string }
);

/** Without a body weight unless one is given. */
export type SeedSession = Partial<BodyWeight> & {
	id: string;
	userId: string;
	startTime: Date;
	/** Omit for a finished session; `null` for one still in progress. */
	endTime?: Date | null;
	name?: string;
	notes?: string;
	impression?: number | null;
	/** The routine day it was started from. */
	templateId?: string;
	/** Set groups in workout order; the first is order 0. */
	groups: SeedSet[][];
};

export type SeedExercise = {
	id: string;
	name: string;
	/** Only a built-in exercise has one. */
	catalogKey?: string;
	/** Omit for a shared exercise. */
	createdByUserId?: string;
	level?: ExerciseLevel;
	force?: ExerciseForce;
	mechanic?: ExerciseMechanic;
	/** `"external"` by default. */
	loadType?: ExerciseLoadType;
	/** The id of an exercise that was added before this one. */
	unassistedVersionId?: string;
	archivedAt?: Date;
	/** Equipment and muscles by name; each is added if it doesn't exist yet. */
	equipment?: string;
	primaryMuscles?: string[];
	secondaryMuscles?: string[];
	instructions?: string[];
};

/** Users `user_1` and `user_2`, the seeded units, and exercises `ex_1` and `ex_2`. */
export async function seedReferenceData(db: Db): Promise<void> {
	await db.insert(schema.users).values(
		["user_1", "user_2"].map((id) => ({
			id,
			name: id,
			email: `${id}@example.com`,
		})),
	);
	await db
		.insert(schema.weightUnits)
		.values(WEIGHT_UNITS.map((name) => ({ id: name, name })));
	await db
		.insert(schema.repetitionUnits)
		.values(REPETITION_UNITS.map((name) => ({ id: name, name })));
	await db
		.insert(schema.categories)
		.values([{ id: "strength", name: "Strength" }]);
	await db.insert(schema.exercises).values(
		["ex_1", "ex_2"].map((id) => ({
			id,
			name: id,
			categoryId: "strength",
		})),
	);
}

/** A user, with a profile when `role` is given. */
export async function addUser(
	db: Db,
	{
		id,
		email = `${id}@example.com`,
		role,
	}: { id: string; email?: string; role?: Role },
): Promise<void> {
	await db.insert(schema.users).values({ id, name: id, email });
	if (role) {
		await db
			.insert(schema.userProfiles)
			.values({ id: `${id}_profile`, userId: id, role });
	}
}

/** An exercise in the seeded `Strength` category. */
export async function addExercise(
	db: Db,
	{
		equipment,
		primaryMuscles = [],
		secondaryMuscles = [],
		instructions = [],
		...exercise
	}: SeedExercise,
): Promise<void> {
	const exerciseId = exercise.id;
	if (equipment) {
		await db
			.insert(schema.equipment)
			.values({ id: equipment, name: equipment })
			.onConflictDoNothing();
	}
	await db.insert(schema.exercises).values({
		...exercise,
		categoryId: "strength",
		equipmentId: equipment,
	});
	for (const [table, muscles] of [
		[schema.exercisePrimaryMuscles, primaryMuscles],
		[schema.exerciseSecondaryMuscles, secondaryMuscles],
	] as const) {
		for (const muscle of muscles) {
			await db
				.insert(schema.muscleGroups)
				.values({ id: muscle, name: muscle })
				.onConflictDoNothing();
			await db.insert(table).values({
				id: `${exerciseId}_${muscle}`,
				exerciseId,
				muscleGroupId: muscle,
			});
		}
	}
	for (const [order, instruction] of instructions.entries()) {
		await db.insert(schema.exerciseInstructions).values({
			id: `${exerciseId}_instruction_${order}`,
			exerciseId,
			instruction,
			order,
		});
	}
}

/** A workout session with its set groups and sets. Sets default to completed. */
export async function addSession(db: Db, session: SeedSession): Promise<void> {
	await db.insert(schema.workoutSessions).values({
		id: session.id,
		userId: session.userId,
		name: session.name ?? session.id,
		notes: session.notes,
		impression: session.impression,
		templateId: session.templateId,
		bodyWeight: session.bodyWeight,
		bodyWeightUnit: session.bodyWeightUnit,
		startTime: session.startTime,
		endTime:
			session.endTime === undefined
				? new Date(session.startTime.getTime() + 3_600_000)
				: session.endTime,
	});
	await addPlan(
		db,
		{ userId: session.userId, sessionId: session.id },
		session.groups.map((sets, order) => ({ order, sets })),
	);
}

/** A routine without any days. */
export async function addRoutine(
	db: Db,
	routine: { id: string; userId: string; name?: string; description?: string },
): Promise<void> {
	await db
		.insert(schema.routines)
		.values({ ...routine, name: routine.name ?? routine.id });
}

/** A routine day without any sets, in a routine of its own unless `routineId` names one. */
export async function addRoutineDay(
	db: Db,
	day: {
		id: string;
		userId: string;
		description?: string;
		routineId?: string;
		weekdays?: number[];
	},
): Promise<void> {
	const routineId = day.routineId ?? `${day.id}_routine`;
	if (!day.routineId) {
		await addRoutine(db, { id: routineId, userId: day.userId });
	}
	await db.insert(schema.routineDays).values({
		id: day.id,
		routineId,
		userId: day.userId,
		description: day.description ?? day.id,
	});
	for (const weekday of day.weekdays ?? []) {
		await db.insert(schema.routineDayWeekdays).values({
			id: `${day.id}_${weekday}`,
			routineDayId: day.id,
			weekday,
		});
	}
}

/** Set groups and sets for a session or routine day, inserted in the given sequence. */
export async function addPlan(
	db: Db,
	{ userId, ...owner }: SeedPlanOwner,
	groups: SeedPlanGroup[],
): Promise<void> {
	const ownerId = "sessionId" in owner ? owner.sessionId : owner.routineDayId;
	for (const { sets, ...group } of groups) {
		const groupId = group.id ?? `${ownerId}_group_${group.order}`;
		await db
			.insert(schema.workoutSetGroups)
			.values({ ...group, ...owner, id: groupId, userId });
		await db.insert(schema.workoutSets).values(
			sets.map((set) => ({
				id: set.id ?? `${groupId}_set_${set.order}`,
				userId,
				setGroupId: groupId,
				exerciseId: set.exerciseId,
				order: set.order,
				type: set.type ?? "NORMAL",
				reps: set.reps ?? 5,
				weight: set.weight ?? 100,
				restTime: set.restTime,
				rpe: set.rpe,
				completed: set.completed ?? true,
				weightUnitId: set.weightUnit ?? WEIGHT_UNIT.kg,
				repetitionUnitId: set.repetitionUnit ?? REPETITION_UNIT.repetitions,
			})),
		);
	}
}

/** A gym with its equipment in the given order; each is added if it doesn't exist yet. */
export async function addGym(
	db: Db,
	{
		equipmentIds = [],
		...gym
	}: {
		id: string;
		userId: string;
		name: string;
		equipmentIds?: string[];
	},
): Promise<void> {
	await db.insert(schema.gyms).values(gym);
	for (const equipmentId of equipmentIds) {
		await db
			.insert(schema.equipment)
			.values({ id: equipmentId, name: equipmentId })
			.onConflictDoNothing();
		await db.insert(schema.gymEquipment).values({
			id: `${gym.id}_${equipmentId}`,
			gymId: gym.id,
			equipmentId,
		});
	}
}

/** A profile for `userId` with the given default units, and body weight if any. */
export async function addProfile(
	db: Db,
	userId: string,
	defaultWeightUnit: SeedWeightUnit | null,
	defaultRepetitionUnit: SeedRepetitionUnit | null = null,
	bodyWeight?: BodyWeight,
): Promise<void> {
	await db.insert(schema.userProfiles).values({
		id: `${userId}_profile`,
		userId,
		defaultWeightUnitId: defaultWeightUnit,
		defaultRepetitionUnitId: defaultRepetitionUnit,
		...bodyWeight,
	});
}
