import { createFileRoute } from "@tanstack/react-router";
import { asc, eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { type AuthSession, requireAuth } from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { saveSessionAsRoutineSchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/sessions/$id/save-as-routine")({
	server: {
		handlers: {
			// POST /api/sessions/[id]/save-as-routine - Create a new routine from session sets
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

					const body = await parseJsonBody(request, saveSessionAsRoutineSchema);
					const routineName =
						body.routineName?.trim() || session.name.trim() || "Custom Routine";
					const dayDescription =
						body.dayDescription?.trim() || session.name.trim() || "Day 1";

					const sessionSetGroups = await db.query.workoutSetGroups.findMany({
						where: eq(schema.workoutSetGroups.sessionId, session.id),
						orderBy: [asc(schema.workoutSetGroups.order)],
						with: {
							sets: {
								orderBy: [asc(schema.workoutSets.order)],
							},
						},
					});

					const routineId = nanoid();
					const routineDayId = nanoid();

					await db.transaction(async (tx) => {
						await tx.insert(schema.routines).values({
							id: routineId,
							userId: authSession.user.id,
							name: routineName,
						});

						await tx.insert(schema.routineDays).values({
							id: routineDayId,
							routineId,
							userId: authSession.user.id,
							description: dayDescription,
						});

						for (const [groupOrder, group] of sessionSetGroups.entries()) {
							const newGroupId = nanoid();
							await tx.insert(schema.workoutSetGroups).values({
								id: newGroupId,
								userId: authSession.user.id,
								routineDayId,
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
					});

					return Response.json(
						{
							success: true,
							routineId,
							routineDayId,
						},
						{ status: 201 },
					);
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to save session as routine" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
