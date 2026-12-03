import { createFileRoute } from "@tanstack/react-router";
import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { requireAuth } from "@/lib/auth-middleware";
import { withSessionsData } from "@/lib/data-loaders";
import {
	formatSessionsToCsv,
	type OpenFitJsonExport,
} from "@/lib/data-portability";
import { parseSearchParams } from "@/lib/request-helpers";
import { exportQuerySchema } from "@/lib/request-schemas";

function getDateStamp(): string {
	return new Date().toISOString().slice(0, 10);
}

export const Route = createFileRoute("/api/export")({
	server: {
		handlers: {
			GET: async ({ request }: { request: Request }) => {
				try {
					const session = await requireAuth(request);
					const { searchParams } = new URL(request.url);
					const { format } = parseSearchParams(searchParams, exportQuerySchema);
					const userId = session.user.id;
					const dateStamp = getDateStamp();

					const userSessions = await db.query.workoutSessions.findMany({
						where: eq(schema.workoutSessions.userId, userId),
						orderBy: desc(schema.workoutSessions.startTime),
					});
					const sessionsWithData = await withSessionsData(userSessions);

					if (format === "csv") {
						const csv = formatSessionsToCsv(sessionsWithData);
						return new Response(csv, {
							status: 200,
							headers: {
								"Content-Type": "text/csv; charset=utf-8",
								"Content-Disposition": `attachment; filename="openfit-export-${dateStamp}.csv"`,
							},
						});
					}

					const [profile, userGyms, customExercises, userRoutines] =
						await Promise.all([
							db.query.userProfiles.findFirst({
								where: eq(schema.userProfiles.userId, userId),
								with: {
									defaultWeightUnit: true,
									defaultRepetitionUnit: true,
								},
							}),
							db.query.gyms.findMany({
								where: eq(schema.gyms.userId, userId),
								orderBy: asc(schema.gyms.name),
								with: {
									equipment: {
										with: {
											equipment: true,
										},
									},
								},
							}),
							db.query.exercises.findMany({
								where: eq(schema.exercises.createdByUserId, userId),
								orderBy: asc(schema.exercises.name),
								with: {
									category: true,
									equipment: true,
									primaryMuscles: {
										with: {
											muscleGroup: true,
										},
									},
									secondaryMuscles: {
										with: {
											muscleGroup: true,
										},
									},
									instructions: {
										orderBy: asc(schema.exerciseInstructions.order),
									},
								},
							}),
							db.query.routines.findMany({
								where: eq(schema.routines.userId, userId),
								orderBy: asc(schema.routines.name),
								with: {
									days: {
										orderBy: asc(schema.routineDays.createdAt),
										with: {
											weekdays: true,
											setGroups: {
												orderBy: asc(schema.workoutSetGroups.order),
												with: {
													sets: {
														orderBy: asc(schema.workoutSets.order),
														with: {
															exercise: true,
															weightUnit: true,
															repetitionUnit: true,
														},
													},
												},
											},
										},
									},
								},
							}),
						]);

					const exportPayload: OpenFitJsonExport = {
						version: 1,
						exportedAt: new Date().toISOString(),
						profile: {
							theme: profile?.theme ?? "system",
							defaultWeightUnit: profile?.defaultWeightUnit?.name ?? null,
							defaultRepetitionUnit:
								profile?.defaultRepetitionUnit?.name ?? null,
						},
						gyms: userGyms.map((gym) => ({
							name: gym.name,
							equipment: gym.equipment.map((entry) => entry.equipment.name),
						})),
						customExercises: customExercises.map((exercise) => ({
							name: exercise.name,
							category: exercise.category?.name ?? null,
							level: exercise.level,
							equipment: exercise.equipment?.name ?? null,
							force: exercise.force ?? null,
							mechanic: exercise.mechanic ?? null,
							primaryMuscles: exercise.primaryMuscles.map(
								(pm) => pm.muscleGroup.name,
							),
							secondaryMuscles: exercise.secondaryMuscles.map(
								(sm) => sm.muscleGroup.name,
							),
							instructions: exercise.instructions.map(
								(inst) => inst.instruction,
							),
						})),
						routines: userRoutines.map((routine) => ({
							name: routine.name,
							description: routine.description ?? null,
							days: routine.days.map((day) => ({
								description: day.description,
								weekdays: day.weekdays.map((w) => w.weekday),
								setGroups: day.setGroups.map((group) => ({
									type: group.type,
									comment: group.comment ?? null,
									sets: group.sets.map((set) => ({
										exerciseName: set.exercise?.name ?? "Unknown Exercise",
										type: set.type,
										reps: set.reps,
										repetitionUnit: set.repetitionUnit?.name ?? null,
										weight: set.weight,
										weightUnit: set.weightUnit?.name ?? null,
										restTime: set.restTime,
										rpe: set.rpe ?? null,
										completed: set.completed,
									})),
								})),
							})),
						})),
						sessions: sessionsWithData.map((workoutSession) => ({
							name: workoutSession.name,
							notes: workoutSession.notes ?? "",
							impression: workoutSession.impression ?? null,
							startTime: new Date(workoutSession.startTime).toISOString(),
							endTime: workoutSession.endTime
								? new Date(workoutSession.endTime).toISOString()
								: null,
							setGroups: workoutSession.setGroups.map((group) => ({
								type: group.type,
								comment: group.comment ?? null,
								sets: group.sets.map((set) => ({
									exerciseName: set.exercise?.name ?? "Unknown Exercise",
									type: set.type,
									reps: set.reps,
									repetitionUnit: set.repetitionUnit?.name ?? null,
									weight: set.weight,
									weightUnit: set.weightUnit?.name ?? null,
									restTime: set.restTime,
									rpe: set.rpe ?? null,
									completed: set.completed,
								})),
							})),
						})),
					};

					return new Response(JSON.stringify(exportPayload, null, 2), {
						status: 200,
						headers: {
							"Content-Type": "application/json; charset=utf-8",
							"Content-Disposition": `attachment; filename="openfit-export-${dateStamp}.json"`,
						},
					});
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to export data" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
