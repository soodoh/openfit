import { createFileRoute } from "@tanstack/react-router";
import { and, asc, desc, eq, inArray, isNotNull, ne } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import type { LastPerformanceResponse } from "@/lib/api-types";
import { type AuthSession, requireAuth } from "@/lib/auth-middleware";
import { parseSearchParams } from "@/lib/request-helpers";
import { lastPerformanceQuerySchema } from "@/lib/request-schemas";

function serializeDate(value: Date | string): string {
	return typeof value === "string" ? value : value.toISOString();
}

export const Route = createFileRoute("/api/exercises/last-performance")({
	server: {
		handlers: {
			// GET /api/exercises/last-performance - Get most recent completed sets for exercises
			GET: async ({ request }: { request: Request }) => {
				let session: NonNullable<AuthSession>;
				try {
					session = await requireAuth(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}

				try {
					const { searchParams } = new URL(request.url);
					const { exerciseIds, excludeSessionId } = parseSearchParams(
						searchParams,
						lastPerformanceQuerySchema,
					);

					if (exerciseIds.length === 0) {
						return Response.json({});
					}

					const conditions = [
						inArray(schema.workoutSets.exerciseId, exerciseIds),
						eq(schema.workoutSets.userId, session.user.id),
						eq(schema.workoutSets.completed, true),
						eq(schema.workoutSessions.userId, session.user.id),
						isNotNull(schema.workoutSessions.endTime),
					];

					if (excludeSessionId) {
						conditions.push(ne(schema.workoutSessions.id, excludeSessionId));
					}

					const rows = await db
						.select({
							exerciseId: schema.workoutSets.exerciseId,
							order: schema.workoutSets.order,
							type: schema.workoutSets.type,
							reps: schema.workoutSets.reps,
							weight: schema.workoutSets.weight,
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
						.where(and(...conditions))
						.orderBy(
							desc(schema.workoutSessions.startTime),
							asc(schema.workoutSetGroups.order),
							asc(schema.workoutSets.order),
						);

					const result: LastPerformanceResponse = {};

					for (const row of rows) {
						const existing = result[row.exerciseId];
						if (!existing) {
							result[row.exerciseId] = {
								sessionId: row.sessionId,
								sessionName: row.sessionName,
								date: serializeDate(row.sessionStartTime),
								sets: [
									{
										order: row.order,
										type: row.type,
										reps: row.reps,
										weight: row.weight,
										weightUnit: row.weightUnitName ?? "",
										repetitionUnit: row.repetitionUnitName ?? "",
									},
								],
							};
							continue;
						}

						if (existing.sessionId !== row.sessionId) {
							continue;
						}

						existing.sets.push({
							order: row.order,
							type: row.type,
							reps: row.reps,
							weight: row.weight,
							weightUnit: row.weightUnitName ?? "",
							repetitionUnit: row.repetitionUnitName ?? "",
						});
					}

					return Response.json(result);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to fetch last performance" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
