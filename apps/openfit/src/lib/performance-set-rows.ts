import { and, asc, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import type { ExerciseLoadType } from "@/db/schema/exercises";
import type { BodyWeight } from "@/lib/body-weight";

/** A completed set, with the body weight recorded on its session. */
export type PerformanceSetRow = BodyWeight & {
	setId: string;
	exerciseId: string;
	order: number;
	type: (typeof schema.workoutSets.$inferSelect)["type"];
	/** What the exercise's weights mean now, whenever the set was logged. */
	loadType: ExerciseLoadType;
	reps: number;
	weight: number;
	weightUnitName: string | null;
	repetitionUnitName: string | null;
	sessionId: string;
	sessionName: string;
	sessionStartTime: Date;
};

export type PerformanceSetRowFilter = {
	/** Only these exercises. Omit for all; an empty list matches nothing. */
	exerciseIds?: string[];
	/** Leave out every set of this session. */
	excludeSessionId?: string;
};

/**
 * One user's performance: completed sets of finished sessions, as flat rows.
 *
 * Rows are newest session first (start time, descending), then session id, then
 * the set's position in the session (set group order, then set order), so
 * sessions that share a start time always come back in the same order.
 */
export async function loadPerformanceSetRows(
	userId: string,
	{ exerciseIds, excludeSessionId }: PerformanceSetRowFilter = {},
): Promise<PerformanceSetRow[]> {
	if (exerciseIds?.length === 0) {
		return [];
	}

	const conditions = [
		eq(schema.workoutSets.userId, userId),
		eq(schema.workoutSets.completed, true),
		eq(schema.workoutSessions.userId, userId),
		isNotNull(schema.workoutSessions.endTime),
	];
	if (exerciseIds) {
		conditions.push(inArray(schema.workoutSets.exerciseId, exerciseIds));
	}
	if (excludeSessionId) {
		conditions.push(ne(schema.workoutSessions.id, excludeSessionId));
	}

	return db
		.select({
			setId: schema.workoutSets.id,
			exerciseId: schema.workoutSets.exerciseId,
			order: schema.workoutSets.order,
			type: schema.workoutSets.type,
			loadType: schema.exercises.loadType,
			reps: schema.workoutSets.reps,
			weight: schema.workoutSets.weight,
			weightUnitName: schema.weightUnits.name,
			repetitionUnitName: schema.repetitionUnits.name,
			sessionId: schema.workoutSessions.id,
			sessionName: schema.workoutSessions.name,
			sessionStartTime: schema.workoutSessions.startTime,
			bodyWeight: schema.workoutSessions.bodyWeight,
			bodyWeightUnit: schema.workoutSessions.bodyWeightUnit,
		})
		.from(schema.workoutSets)
		.innerJoin(
			schema.workoutSetGroups,
			eq(schema.workoutSets.setGroupId, schema.workoutSetGroups.id),
		)
		.innerJoin(
			schema.workoutSessions,
			eq(schema.workoutSetGroups.sessionId, schema.workoutSessions.id),
		)
		.innerJoin(
			schema.exercises,
			eq(schema.workoutSets.exerciseId, schema.exercises.id),
		)
		.leftJoin(
			schema.weightUnits,
			eq(schema.workoutSets.weightUnitId, schema.weightUnits.id),
		)
		.leftJoin(
			schema.repetitionUnits,
			eq(schema.workoutSets.repetitionUnitId, schema.repetitionUnits.id),
		)
		.where(and(...conditions))
		.orderBy(
			desc(schema.workoutSessions.startTime),
			asc(schema.workoutSessions.id),
			asc(schema.workoutSetGroups.order),
			asc(schema.workoutSets.order),
		);
}
