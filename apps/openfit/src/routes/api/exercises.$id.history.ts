import { createFileRoute } from "@tanstack/react-router";
import { and, asc, desc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import type {
	ExerciseHistoryResponse,
	ExerciseHistorySessionDto,
	ExercisePersonalBestRecord,
} from "@/lib/api-types";
import { type AuthSession, requireAuth } from "@/lib/auth-middleware";
import {
	calculateEstimated1RM,
	calculateSetVolume,
} from "@/lib/exercise-metrics";

const MAX_HISTORY_SESSIONS = 20;

function serializeDate(value: Date | string): string {
	return typeof value === "string" ? value : value.toISOString();
}

/**
 * The earliest session to reach a value holds the record: a strictly greater
 * value replaces it, and an equal value only does when it comes from an
 * earlier session (start time, then id, as dashboard analytics orders them).
 * Within one session the set reached first keeps it.
 */
function takesRecord(
	current: ExercisePersonalBestRecord | null,
	value: number,
	sessionId: string,
	date: string,
): boolean {
	if (!current) {
		return true;
	}
	if (value !== current.value) {
		return value > current.value;
	}
	if (sessionId === current.sessionId) {
		return false;
	}
	const timeDiff = new Date(date).getTime() - new Date(current.date).getTime();
	if (timeDiff !== 0) {
		return timeDiff < 0;
	}
	return sessionId.localeCompare(current.sessionId) < 0;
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
				let session: NonNullable<AuthSession>;
				try {
					session = await requireAuth(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}

				const { id } = params;

				try {
					const rows = await db
						.select({
							id: schema.workoutSets.id,
							type: schema.workoutSets.type,
							reps: schema.workoutSets.reps,
							weight: schema.workoutSets.weight,
							completed: schema.workoutSets.completed,
							weightUnitName: schema.weightUnits.name,
							repetitionUnitName: schema.repetitionUnits.name,
							sessionId: schema.workoutSessions.id,
							sessionName: schema.workoutSessions.name,
							sessionStartTime: schema.workoutSessions.startTime,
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
						.leftJoin(
							schema.weightUnits,
							eq(schema.workoutSets.weightUnitId, schema.weightUnits.id),
						)
						.leftJoin(
							schema.repetitionUnits,
							eq(
								schema.workoutSets.repetitionUnitId,
								schema.repetitionUnits.id,
							),
						)
						.where(
							and(
								eq(schema.workoutSets.exerciseId, id),
								eq(schema.workoutSets.userId, session.user.id),
								eq(schema.workoutSets.completed, true),
								eq(schema.workoutSessions.userId, session.user.id),
								isNotNull(schema.workoutSessions.endTime),
							),
						)
						.orderBy(
							desc(schema.workoutSessions.startTime),
							asc(schema.workoutSetGroups.order),
							asc(schema.workoutSets.order),
						);

					let maxWeight: ExercisePersonalBestRecord | null = null;
					let bestE1rm: ExercisePersonalBestRecord | null = null;
					let bestSetVolume: ExercisePersonalBestRecord | null = null;

					const sessionMap = new Map<string, ExerciseHistorySessionDto>();

					for (const row of rows) {
						const date = serializeDate(row.sessionStartTime);
						const weightUnit = row.weightUnitName ?? "";
						const repetitionUnit = row.repetitionUnitName ?? "";
						const e1rm = calculateEstimated1RM(row.weight, row.reps);
						const volume = calculateSetVolume(row.weight, row.reps);

						if (
							row.weight > 0 &&
							takesRecord(maxWeight, row.weight, row.sessionId, date)
						) {
							maxWeight = {
								value: row.weight,
								unit: weightUnit,
								date,
								sessionId: row.sessionId,
							};
						}
						if (e1rm > 0 && takesRecord(bestE1rm, e1rm, row.sessionId, date)) {
							bestE1rm = {
								value: e1rm,
								unit: weightUnit,
								date,
								sessionId: row.sessionId,
							};
						}
						if (
							volume > 0 &&
							takesRecord(bestSetVolume, volume, row.sessionId, date)
						) {
							bestSetVolume = {
								value: volume,
								unit: weightUnit,
								date,
								sessionId: row.sessionId,
							};
						}

						let sessionEntry = sessionMap.get(row.sessionId);
						if (!sessionEntry) {
							sessionEntry = {
								sessionId: row.sessionId,
								sessionName: row.sessionName,
								date,
								sets: [],
								bestWeight: 0,
								bestE1rm: 0,
								totalVolume: 0,
							};
							sessionMap.set(row.sessionId, sessionEntry);
						}

						sessionEntry.sets.push({
							id: row.id,
							type: row.type,
							reps: row.reps,
							weight: row.weight,
							weightUnit,
							repetitionUnit,
							completed: row.completed,
						});
						if (row.weight > sessionEntry.bestWeight) {
							sessionEntry.bestWeight = row.weight;
						}
						if (e1rm > sessionEntry.bestE1rm) {
							sessionEntry.bestE1rm = e1rm;
						}
						sessionEntry.totalVolume += volume;
					}

					const allSessions = Array.from(sessionMap.values()).sort(
						(a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
					);

					const response: ExerciseHistoryResponse = {
						exerciseId: id,
						personalBests: {
							maxWeight,
							bestE1rm,
							bestSetVolume,
							totalSessions: allSessions.length,
						},
						sessions: allSessions.slice(0, MAX_HISTORY_SESSIONS),
					};

					return Response.json(response);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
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
