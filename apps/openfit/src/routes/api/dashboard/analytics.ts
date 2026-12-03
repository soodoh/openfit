import { createFileRoute } from "@tanstack/react-router";
import { and, asc, eq, isNotNull } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { computeDashboardAnalytics } from "@/lib/analytics";
import { type AuthSession, requireAuth } from "@/lib/auth-middleware";

// GET /api/dashboard/analytics - Get progress analytics, volume tracking, and personal records
export const Route = createFileRoute("/api/dashboard/analytics")({
	server: {
		handlers: {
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
					const sessions = await db.query.workoutSessions.findMany({
						where: and(
							eq(schema.workoutSessions.userId, session.user.id),
							isNotNull(schema.workoutSessions.endTime),
						),
						orderBy: [asc(schema.workoutSessions.startTime)],
						with: {
							setGroups: {
								orderBy: [schema.workoutSetGroups.order],
								with: {
									sets: {
										where: eq(schema.workoutSets.completed, true),
										orderBy: [schema.workoutSets.order],
										with: {
											weightUnit: true,
											exercise: {
												with: {
													primaryMuscles: {
														with: {
															muscleGroup: true,
														},
													},
												},
											},
										},
									},
								},
							},
						},
					});

					const analytics = computeDashboardAnalytics(sessions, new Date());
					return Response.json(analytics);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to fetch dashboard analytics" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
