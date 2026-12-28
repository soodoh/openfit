import { createFileRoute } from "@tanstack/react-router";
import type {
	ExerciseHistoryResponse,
	ExerciseHistorySessionDto,
	ExercisePersonalBestRecord,
	ExercisePersonalBests,
	ExerciseSetWeightRecord,
} from "@/lib/api-types";
import { buildAssistedProgress } from "@/lib/assisted-progress";
import { checkSignedIn } from "@/lib/auth-middleware";
import { listAssistedProgressExercises } from "@/lib/exercise-catalog";
import { loadPerformanceSetRows } from "@/lib/performance-set-rows";
import {
	buildPersonalRecordLedger,
	type ExerciseRecords,
	type RecordHolder,
	type SetWeightRecordHolder,
	type WeightUnitName,
} from "@/lib/personal-records";
import { loadDisplayWeightUnit } from "@/lib/profile-weight-unit";

const MAX_HISTORY_SESSIONS = 20;

function toPersonalBestRecord(
	holder: RecordHolder,
	unit: WeightUnitName,
): ExercisePersonalBestRecord {
	return {
		value: holder.value,
		unit,
		date: holder.sessionStartTime.toISOString(),
		sessionId: holder.sessionId,
	};
}

function toSetWeightRecord(
	holder: SetWeightRecordHolder,
	unit: WeightUnitName,
): ExerciseSetWeightRecord {
	return { ...toPersonalBestRecord(holder, unit), reps: holder.reps };
}

function toPersonalBests(
	records: ExerciseRecords,
	unit: WeightUnitName,
	totalSessions: number,
): ExercisePersonalBests {
	switch (records.loadType) {
		case "external": {
			const { heaviestWeight, estimated1RM, setVolume } = records;
			return {
				loadType: records.loadType,
				maxWeight: heaviestWeight && toPersonalBestRecord(heaviestWeight, unit),
				bestE1rm: estimated1RM && toPersonalBestRecord(estimated1RM, unit),
				bestSetVolume: setVolume && toPersonalBestRecord(setVolume, unit),
				totalSessions,
			};
		}
		case "assisted": {
			const { leastAssistance } = records;
			return {
				loadType: records.loadType,
				leastAssistance:
					leastAssistance && toSetWeightRecord(leastAssistance, unit),
				totalSessions,
			};
		}
		case "bodyweight": {
			const { heaviestAddedWeight, mostReps } = records;
			return {
				loadType: records.loadType,
				heaviestAddedWeight:
					heaviestAddedWeight && toSetWeightRecord(heaviestAddedWeight, unit),
				mostReps: mostReps && {
					reps: mostReps.reps,
					addedWeight: mostReps.addedWeight,
					unit,
					date: mostReps.sessionStartTime.toISOString(),
					sessionId: mostReps.sessionId,
				},
				totalSessions,
			};
		}
	}
}

export const Route = createFileRoute("/api/exercises/$id/history")({
	server: {
		handlers: {
			// GET /api/exercises/$id/history - Get user's completed workout history for an exercise
			GET: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
				}

				const { id } = params;

				try {
					const charted = await listAssistedProgressExercises(
						{ userId: session.user.id },
						id,
					);
					const [allRows, unit] = await Promise.all([
						loadPerformanceSetRows(session.user.id, {
							exerciseIds: [id, ...charted.map((exercise) => exercise.id)],
						}),
						loadDisplayWeightUnit(session.user.id),
					]);
					// Everything but the assisted progress is about this exercise alone.
					const rows = allRows.filter((row) => row.exerciseId === id);
					const ledger = buildPersonalRecordLedger(rows, unit);
					const records = ledger.records(id);

					// Rows come newest session first, each session's sets in order.
					const sessionMap = new Map<string, ExerciseHistorySessionDto>();
					for (const row of rows) {
						let sessionEntry = sessionMap.get(row.sessionId);
						if (!sessionEntry) {
							const bests = ledger.sessionBests(row.sessionId, id);
							sessionEntry = {
								sessionId: row.sessionId,
								sessionName: row.sessionName,
								date: row.sessionStartTime.toISOString(),
								sets: [],
								bestWeight: bests?.heaviestWeight ?? 0,
								bestE1rm: bests?.estimated1RM ?? 0,
								totalVolume: bests?.totalVolume ?? 0,
								holdsE1rmRecord:
									records.loadType === "external" &&
									records.estimated1RM?.sessionId === row.sessionId,
							};
							sessionMap.set(row.sessionId, sessionEntry);
						}
						sessionEntry.sets.push({
							id: row.setId,
							type: row.type,
							reps: row.reps,
							weight: row.weight,
							weightUnit: row.weightUnitName ?? "",
							repetitionUnit: row.repetitionUnitName ?? "",
							completed: true,
						});
					}
					const allSessions = Array.from(sessionMap.values());

					const history: ExerciseHistoryResponse = {
						exerciseId: id,
						personalBests: toPersonalBests(records, unit, allSessions.length),
						sessions: allSessions.slice(0, MAX_HISTORY_SESSIONS),
						assistedProgress: buildAssistedProgress(charted, allRows, unit),
					};

					return Response.json(history);
				} catch {
					return Response.json(
						{ error: "Failed to fetch exercise history" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
