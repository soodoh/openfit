import { schema } from "@/db/schema";
import type { TestDatabase } from "@/test/test-db";

type Db = TestDatabase["db"];
type SetType = (typeof schema.workoutSets.$inferSelect)["type"];

export type SeedSet = {
	exerciseId: string;
	order: number;
	type?: SetType;
	reps?: number;
	weight?: number;
	completed?: boolean;
	/** `"kg"` (default) or `"lbs"`. */
	weightUnit?: "kg" | "lbs";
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

/** Users `user_1` and `user_2`, kg and lbs, Reps, and exercises `ex_1` and `ex_2`. */
export async function seedReferenceData(db: Db): Promise<void> {
	await db.insert(schema.users).values(
		["user_1", "user_2"].map((id) => ({
			id,
			name: id,
			email: `${id}@example.com`,
		})),
	);
	await db.insert(schema.weightUnits).values([
		{ id: "kg", name: "kg" },
		{ id: "lbs", name: "lbs" },
	]);
	await db
		.insert(schema.repetitionUnits)
		.values([{ id: "reps", name: "Reps" }]);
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
				repetitionUnitId: "reps",
			})),
		);
	}
}
