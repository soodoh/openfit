import { createFileRoute } from "@tanstack/react-router";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { type AuthSession, requireAuth } from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { createSetSchema } from "@/lib/request-schemas";
import { resolveSetUnitIds } from "@/lib/set-unit-defaults";
export const Route = createFileRoute("/api/sets")({
	server: {
		handlers: {
			// POST /api/sets - Create a new set
			POST: async ({ request }: { request: Request }) => {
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
					const body = await parseJsonBody(request, createSetSchema);
					const {
						setGroupId,
						exerciseId,
						type,
						reps,
						repetitionUnitId,
						weight,
						weightUnitId,
						restTime,
						rpe,
					} = body;
					// Verify set group ownership
					const setGroup = await db.query.workoutSetGroups.findFirst({
						where: eq(schema.workoutSetGroups.id, setGroupId),
					});
					if (!setGroup || setGroup.userId !== session.user.id) {
						return Response.json({ error: "Unauthorized" }, { status: 403 });
					}
					// Determine if set should be auto-completed
					let shouldAutoComplete = false;
					if (setGroup.sessionId) {
						const workoutSession = await db.query.workoutSessions.findFirst({
							where: eq(schema.workoutSessions.id, setGroup.sessionId),
						});
						if (workoutSession?.endTime) {
							shouldAutoComplete = true;
						}
					}
					// Get existing sets in this group to determine order and exercise-scoped defaults
					const existingSets = await db.query.workoutSets.findMany({
						where: eq(schema.workoutSets.setGroupId, setGroupId),
					});
					const lastSetInGroup = existingSets.reduce<
						(typeof existingSets)[number] | undefined
					>(
						(highest, current) =>
							!highest || current.order > highest.order ? current : highest,
						undefined,
					);
					const nextOrder = lastSetInGroup ? lastSetInGroup.order + 1 : 0;
					const lastExerciseSet = existingSets.reduce<
						(typeof existingSets)[number] | undefined
					>(
						(highest, current) =>
							current.exerciseId === exerciseId &&
							(!highest || current.order > highest.order)
								? current
								: highest,
						undefined,
					);
					const unitIds = await resolveSetUnitIds(session.user.id, {
						repetitionUnitId:
							repetitionUnitId ?? lastExerciseSet?.repetitionUnitId,
						weightUnitId: weightUnitId ?? lastExerciseSet?.weightUnitId,
					});
					if (!unitIds) {
						return Response.json(
							{ error: "Units not found - please seed the database first" },
							{ status: 500 },
						);
					}
					const setId = nanoid();
					await db.insert(schema.workoutSets).values({
						id: setId,
						userId: session.user.id,
						setGroupId,
						exerciseId,
						type: type ?? lastExerciseSet?.type ?? "NORMAL",
						order: nextOrder,
						reps: reps ?? lastExerciseSet?.reps ?? 10,
						repetitionUnitId: unitIds.repetitionUnitId,
						weight: weight ?? lastExerciseSet?.weight ?? 0,
						weightUnitId: unitIds.weightUnitId,
						restTime: restTime ?? lastExerciseSet?.restTime ?? 0,
						rpe: rpe === undefined ? (lastExerciseSet?.rpe ?? null) : rpe,
						completed: shouldAutoComplete,
					});
					const created = await db.query.workoutSets.findFirst({
						where: eq(schema.workoutSets.id, setId),
						with: {
							exercise: true,
							repetitionUnit: true,
							weightUnit: true,
						},
					});
					return Response.json(created, { status: 201 });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to create set" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
