import { createFileRoute } from "@tanstack/react-router";
import { asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { type AuthSession, requireAuth } from "@/lib/auth-middleware";

export const Route = createFileRoute("/api/sessions/$id/sync-template")({
	server: {
		handlers: {
			// POST /api/sessions/[id]/sync-template - Replace template sets with session sets
			POST: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				let authSession: NonNullable<AuthSession>;
				try {
					authSession = await requireAuth(request);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json({ error: "Unauthorized" }, { status: 401 });
				}
				const { id } = params;
				try {
					const session = await db.query.workoutSessions.findFirst({
						where: eq(schema.workoutSessions.id, id),
					});
					if (!session) {
						return Response.json(
							{ error: "Session not found" },
							{ status: 404 },
						);
					}
					if (session.userId !== authSession.user.id) {
						return Response.json({ error: "Unauthorized" }, { status: 403 });
					}
					if (!session.templateId) {
						return Response.json(
							{ error: "Session is not linked to a routine template" },
							{ status: 400 },
						);
					}

					const routineDay = await db.query.routineDays.findFirst({
						where: eq(schema.routineDays.id, session.templateId),
					});
					if (!routineDay) {
						return Response.json(
							{ error: "Routine template not found" },
							{ status: 404 },
						);
					}
					if (routineDay.userId !== authSession.user.id) {
						return Response.json({ error: "Unauthorized" }, { status: 403 });
					}

					const sessionSetGroups = await db.query.workoutSetGroups.findMany({
						where: eq(schema.workoutSetGroups.sessionId, session.id),
						orderBy: [asc(schema.workoutSetGroups.order)],
						with: {
							sets: {
								orderBy: [asc(schema.workoutSets.order)],
							},
						},
					});

					await db.transaction(async (tx) => {
						await tx
							.delete(schema.workoutSetGroups)
							.where(eq(schema.workoutSetGroups.routineDayId, routineDay.id));

						for (const [groupOrder, group] of sessionSetGroups.entries()) {
							const newGroupId = nanoid();
							await tx.insert(schema.workoutSetGroups).values({
								id: newGroupId,
								userId: authSession.user.id,
								routineDayId: routineDay.id,
								sessionId: null,
								type: group.type,
								order: groupOrder,
								comment: group.comment,
							});

							for (const [setOrder, set] of group.sets.entries()) {
								await tx.insert(schema.workoutSets).values({
									id: nanoid(),
									userId: authSession.user.id,
									setGroupId: newGroupId,
									exerciseId: set.exerciseId,
									type: set.type,
									order: setOrder,
									reps: set.reps,
									repetitionUnitId: set.repetitionUnitId,
									weight: set.weight,
									weightUnitId: set.weightUnitId,
									restTime: set.restTime,
									rpe: set.rpe ?? null,
									completed: false,
								});
							}
						}

						await tx
							.update(schema.routineDays)
							.set({ updatedAt: new Date() })
							.where(eq(schema.routineDays.id, routineDay.id));
					});

					return Response.json({
						success: true,
						routineDayId: routineDay.id,
					});
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to sync routine template" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
