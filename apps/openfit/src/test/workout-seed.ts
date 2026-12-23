import { schema } from "@/db/schema";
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

export type SeedSession = {
	id: string;
	userId: string;
	startTime: Date;
	/** Omit for a finished session; `null` for one still in progress. */
	endTime?: Date | null;
	name?: string;
	/** Set groups in workout order; the first is order 0. */
	groups: SeedSet[][];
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

/** A workout session with its set groups and sets. Sets default to completed. */
export async function addSession(db: Db, session: SeedSession): Promise<void> {
	await db.insert(schema.workoutSessions).values({
		id: session.id,
		userId: session.userId,
		name: session.name ?? session.id,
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

/** A routine day in a routine of its own, without any sets. */
export async function addRoutineDay(
	db: Db,
	day: { id: string; userId: string; description?: string },
): Promise<void> {
	const routineId = `${day.id}_routine`;
	await db
		.insert(schema.routines)
		.values({ id: routineId, userId: day.userId, name: routineId });
	await db.insert(schema.routineDays).values({
		id: day.id,
		routineId,
		userId: day.userId,
		description: day.description ?? day.id,
	});
}

/** Set groups and sets for a session or routine day, inserted in the given sequence. */
export async function addPlan(
	db: Db,
	{ userId, ...owner }: SeedPlanOwner,
	groups: SeedPlanGroup[],
): Promise<void> {
	const ownerId = "sessionId" in owner ? owner.sessionId : owner.routineDayId;
	for (const { sets, ...group } of groups) {
		const groupId = `${ownerId}_group_${group.order}`;
		await db
			.insert(schema.workoutSetGroups)
			.values({ ...group, ...owner, id: groupId, userId });
		await db.insert(schema.workoutSets).values(
			sets.map((set) => ({
				id: `${groupId}_set_${set.order}`,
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

/** A profile for `userId` with the given default units. */
export async function addProfile(
	db: Db,
	userId: string,
	defaultWeightUnit: SeedWeightUnit | null,
	defaultRepetitionUnit: SeedRepetitionUnit | null = null,
): Promise<void> {
	await db.insert(schema.userProfiles).values({
		id: `${userId}_profile`,
		userId,
		defaultWeightUnitId: defaultWeightUnit,
		defaultRepetitionUnitId: defaultRepetitionUnit,
	});
}
