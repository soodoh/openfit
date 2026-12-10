import { createFileRoute } from "@tanstack/react-router";
import type { LastPerformanceResponse } from "@/lib/api-types";
import { checkSignedIn } from "@/lib/auth-middleware";
import { loadPerformanceSetRows } from "@/lib/performance-set-rows";
import { parseSearchParams } from "@/lib/request-helpers";
import { lastPerformanceQuerySchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/exercises/last-performance")({
	server: {
		handlers: {
			// GET /api/exercises/last-performance - Get most recent completed sets for exercises
			GET: async ({ request }: { request: Request }) => {
				const { session, response } = await checkSignedIn(request);
				if (!session) {
					return response;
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

					const rows = await loadPerformanceSetRows(session.user.id, {
						exerciseIds,
						excludeSessionId,
					});

					const result: LastPerformanceResponse = {};

					for (const row of rows) {
						const set = {
							order: row.order,
							type: row.type,
							reps: row.reps,
							weight: row.weight,
							weightUnit: row.weightUnitName ?? "",
							repetitionUnit: row.repetitionUnitName ?? "",
						};
						const existing = result[row.exerciseId];
						if (!existing) {
							result[row.exerciseId] = {
								sessionId: row.sessionId,
								sessionName: row.sessionName,
								date: row.sessionStartTime.toISOString(),
								sets: [set],
							};
						} else if (existing.sessionId === row.sessionId) {
							existing.sets.push(set);
						}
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
