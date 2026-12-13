import { createFileRoute } from "@tanstack/react-router";
import type {
	ExerciseHistoryResponse,
	ExerciseHistorySessionDto,
	ExercisePersonalBestRecord,
} from "@/lib/api-types";
import { checkSignedIn } from "@/lib/auth-middleware";
import { loadPerformanceSetRows } from "@/lib/performance-set-rows";
import {
	buildPersonalRecordLedger,
	type RecordHolder,
	type WeightUnitName,
} from "@/lib/personal-records";
import { loadDisplayWeightUnit } from "@/lib/profile-weight-unit";

const MAX_HISTORY_SESSIONS = 20;

function toPersonalBestRecord(
	holder: RecordHolder | null,
	unit: WeightUnitName,
): ExercisePersonalBestRecord | null {
	return (
		holder && {
			value: holder.value,
			unit,
			date: holder.sessionStartTime.toISOString(),
			sessionId: holder.sessionId,
		}
	);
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
					const [rows, unit] = await Promise.all([
						loadPerformanceSetRows(session.user.id, { exerciseIds: [id] }),
						loadDisplayWeightUnit(session.user.id),
					]);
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
						personalBests: {
							maxWeight: toPersonalBestRecord(records.heaviestWeight, unit),
							bestE1rm: toPersonalBestRecord(records.estimated1RM, unit),
							bestSetVolume: toPersonalBestRecord(records.setVolume, unit),
							totalSessions: allSessions.length,
						},
						sessions: allSessions.slice(0, MAX_HISTORY_SESSIONS),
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
