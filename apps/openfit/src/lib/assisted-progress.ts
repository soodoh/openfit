import type {
	AssistedProgress,
	AssistedProgressExercise,
	AssistedProgressPoint,
} from "@/lib/api-types";
import type { ExerciseLink } from "@/lib/contracts/exercise";
import type { PerformanceSetRow } from "@/lib/performance-set-rows";
import {
	buildPersonalRecordLedger,
	type ExerciseRecords,
	type WeightUnitName,
} from "@/lib/personal-records";

type RepresentativeSet = Pick<AssistedProgressExercise, "loadType"> &
	Pick<AssistedProgressPoint, "weight" | "reps">;

/**
 * The set that represents an exercise in a session, given its records within
 * that session alone: the least assistance or the most added weight, then the
 * most reps, then the first. Null when no set qualifies.
 */
function representativeSet(records: ExerciseRecords): RepresentativeSet | null {
	switch (records.loadType) {
		case "external":
			return null;
		case "assisted": {
			const { loadType, leastAssistance: set } = records;
			return set && { loadType, weight: set.value, reps: set.reps };
		}
		case "bodyweight": {
			const { loadType, heaviestAddedWeight: set, mostReps } = records;
			if (set) {
				return { loadType, weight: set.value, reps: set.reps };
			}
			// Nothing was added in any set, so the most reps decide.
			return mostReps && { loadType, weight: 0, reps: mostReps.reps };
		}
	}
}

/**
 * The points that chart progress from assisted exercises to their unassisted
 * version, or undefined without any. Takes the exercises with the unassisted
 * one first, and rows as the read adapter loads them: newest session first.
 */
export function buildAssistedProgress(
	exercises: readonly ExerciseLink[],
	rows: readonly PerformanceSetRow[],
	unit: WeightUnitName,
): AssistedProgress | undefined {
	const sessions = Map.groupBy(rows, (row) => row.sessionId);
	const loadTypes = new Map<string, AssistedProgressExercise["loadType"]>();
	const newestFirst: AssistedProgressPoint[] = [];
	for (const [sessionId, sessionRows] of sessions) {
		const ledger = buildPersonalRecordLedger(sessionRows, unit);
		for (const { id: exerciseId } of exercises) {
			const set = representativeSet(ledger.records(exerciseId));
			if (!set) continue;
			loadTypes.set(exerciseId, set.loadType);
			newestFirst.push({
				sessionId,
				date: sessionRows[0].sessionStartTime.toISOString(),
				exerciseId,
				weight: set.weight,
				reps: set.reps,
			});
		}
	}
	if (newestFirst.length === 0) {
		return undefined;
	}
	return {
		unit,
		exercises: exercises.flatMap((exercise) => {
			const loadType = loadTypes.get(exercise.id);
			return loadType ? [{ ...exercise, loadType }] : [];
		}),
		points: newestFirst.reverse(),
	};
}
