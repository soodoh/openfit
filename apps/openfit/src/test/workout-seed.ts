import { schema } from "@/db/schema";
import type { TestDatabase } from "@/test/test-db";

type Db = TestDatabase["db"];
type SetType = (typeof schema.workoutSets.$inferSelect)["type"];

// The unit names `db/seed.ts` seeds; each unit's id is its name.
const WEIGHT_UNITS = ["lb", "kg", "Body Weight"] as const;
const REPETITION_UNITS = [
	"Repetitions",
	"Seconds",
	"Minutes",
	"Miles",
	"Kilometers",
] as const;
export type SeedWeightUnit = (typeof WEIGHT_UNITS)[number];
export type SeedRepetitionUnit = (typeof REPETITION_UNITS)[number];

export type SeedSet = {
	exerciseId: string;
	order: number;
	type?: SetType;
	reps?: number;
	weight?: number;
	completed?: boolean;
	/** Seeded weight unit name; `"kg"` by default. */
	weightUnit?: SeedWeightUnit;
	/** Seeded repetition unit name; `"Repetitions"` by default. */
	repetitionUnit?: SeedRepetitionUnit;
};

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
	for (const [groupOrder, sets] of session.groups.entries()) {
		const groupId = `${session.id}_group_${groupOrder}`;
		await db.insert(schema.workoutSetGroups).values({
			id: groupId,
			userId: session.userId,
			sessionId: session.id,
			order: groupOrder,
		});
		await db.insert(schema.workoutSets).values(
			sets.map((set) => ({
				id: `${groupId}_set_${set.order}`,
				userId: session.userId,
				setGroupId: groupId,
				exerciseId: set.exerciseId,
				order: set.order,
				type: set.type ?? "NORMAL",
				reps: set.reps ?? 5,
				weight: set.weight ?? 100,
				completed: set.completed ?? true,
				weightUnitId: set.weightUnit ?? "kg",
				repetitionUnitId: set.repetitionUnit ?? "Repetitions",
			})),
		);
	}
}

/** A profile for `userId`, with `defaultWeightUnit` as its default weight unit. */
export async function addProfile(
	db: Db,
	userId: string,
	defaultWeightUnit: SeedWeightUnit | null,
): Promise<void> {
	await db.insert(schema.userProfiles).values({
		id: `${userId}_profile`,
		userId,
		defaultWeightUnitId: defaultWeightUnit,
	});
}
