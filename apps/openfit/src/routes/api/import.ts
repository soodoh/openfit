import { createId } from "@paralleldrive/cuid2";
import { createFileRoute } from "@tanstack/react-router";
import { asc, eq, isNull, or } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { requireAuth } from "@/lib/auth-middleware";
import {
	type NormalizedImportSession,
	type OpenFitJsonExport,
	parseOpenFitJsonExport,
	parseWorkoutCsv,
} from "@/lib/data-portability";
import { parseJsonBody } from "@/lib/request-helpers";
import { importDataSchema } from "@/lib/request-schemas";
import { REPETITION_UNIT, WEIGHT_UNIT } from "@/lib/units";

function normalizeKey(value: string): string {
	return value.trim().toLowerCase();
}

function resolveWeightUnitId(
	rawName: string | null | undefined,
	unitByName: Map<string, string>,
	fallbackId: string,
): string {
	if (!rawName) {
		return fallbackId;
	}
	const key = normalizeKey(rawName);
	const direct = unitByName.get(key);
	if (direct) {
		return direct;
	}
	if (key === "lbs" || key === "pound" || key === "pounds") {
		return unitByName.get(normalizeKey(WEIGHT_UNIT.lb)) ?? fallbackId;
	}
	if (key === "kgs" || key === "kilogram" || key === "kilograms") {
		return unitByName.get(normalizeKey(WEIGHT_UNIT.kg)) ?? fallbackId;
	}
	return fallbackId;
}

function resolveRepUnitId(
	rawName: string | null | undefined,
	unitByName: Map<string, string>,
	fallbackId: string,
): string {
	if (!rawName) {
		return fallbackId;
	}
	const key = normalizeKey(rawName);
	const direct = unitByName.get(key);
	if (direct) {
		return direct;
	}
	if (key === "rep" || key === "reps") {
		return (
			unitByName.get(normalizeKey(REPETITION_UNIT.repetitions)) ?? fallbackId
		);
	}
	if (key === "sec" || key === "secs" || key === "s") {
		return unitByName.get(normalizeKey(REPETITION_UNIT.seconds)) ?? fallbackId;
	}
	return fallbackId;
}

export const Route = createFileRoute("/api/import")({
	server: {
		handlers: {
			POST: async ({ request }: { request: Request }) => {
				try {
					const session = await requireAuth(request);
					const body = await parseJsonBody(request, importDataSchema);
					const userId = session.user.id;

					let jsonPayload: OpenFitJsonExport | null = null;
					let normalizedSessions: NormalizedImportSession[] = [];

					try {
						if (body.format === "csv") {
							normalizedSessions = parseWorkoutCsv(body.content);
						} else {
							jsonPayload = parseOpenFitJsonExport(body.content);
							normalizedSessions = jsonPayload.sessions.map((item) => {
								const startTime = new Date(item.startTime);
								const endTime = item.endTime ? new Date(item.endTime) : null;
								return {
									name: item.name,
									startTime: Number.isNaN(startTime.getTime())
										? new Date()
										: startTime,
									endTime:
										endTime && !Number.isNaN(endTime.getTime())
											? endTime
											: null,
									notes: item.notes ?? "",
									impression: item.impression ?? null,
									setGroups: item.setGroups.map((group) => ({
										type: group.type,
										comment: group.comment ?? null,
										sets: group.sets.map((set) => ({
											exerciseName: set.exerciseName,
											type: set.type,
											weight: set.weight,
											weightUnit: set.weightUnit ?? undefined,
											reps: set.reps,
											repetitionUnit: set.repetitionUnit ?? undefined,
											restTime: set.restTime,
											rpe: set.rpe ?? null,
											completed: set.completed,
										})),
									})),
								};
							});
						}
					} catch (parseError) {
						return Response.json(
							{
								error:
									parseError instanceof Error
										? parseError.message
										: "Failed to parse import file",
							},
							{ status: 400 },
						);
					}

					const result = await db.transaction(async (tx) => {
						const [
							visibleExercises,
							allCategories,
							allEquipment,
							allMuscleGroups,
							allWeightUnits,
							allRepUnits,
							userProfile,
						] = await Promise.all([
							tx.query.exercises.findMany({
								where: or(
									isNull(schema.exercises.createdByUserId),
									eq(schema.exercises.createdByUserId, userId),
								),
								// SQLite sorts NULL first, so a name matches an active exercise
								// before an archived one.
								orderBy: asc(schema.exercises.archivedAt),
							}),
							tx.query.categories.findMany({
								orderBy: asc(schema.categories.name),
							}),
							tx.query.equipment.findMany({
								orderBy: asc(schema.equipment.name),
							}),
							tx.query.muscleGroups.findMany({
								orderBy: asc(schema.muscleGroups.name),
							}),
							tx.query.weightUnits.findMany({
								orderBy: asc(schema.weightUnits.name),
							}),
							tx.query.repetitionUnits.findMany({
								orderBy: asc(schema.repetitionUnits.name),
							}),
							tx.query.userProfiles.findFirst({
								where: eq(schema.userProfiles.userId, userId),
							}),
						]);

						const defaultCategoryId = allCategories[0]?.id;
						const defaultWeightUnitId =
							userProfile?.defaultWeightUnitId ?? allWeightUnits[0]?.id;
						const defaultRepUnitId =
							userProfile?.defaultRepetitionUnitId ?? allRepUnits[0]?.id;

						if (
							!defaultCategoryId ||
							!defaultWeightUnitId ||
							!defaultRepUnitId
						) {
							throw Response.json(
								{
									error:
										"Reference data (categories and units) must be seeded before importing",
								},
								{ status: 400 },
							);
						}

						const exerciseByName = new Map<string, string>();
						for (const ex of visibleExercises) {
							const key = normalizeKey(ex.name);
							if (!exerciseByName.has(key)) {
								exerciseByName.set(key, ex.id);
							}
						}

						const categoryByName = new Map(
							allCategories.map((c) => [normalizeKey(c.name), c.id]),
						);
						const equipmentByName = new Map(
							allEquipment.map((e) => [normalizeKey(e.name), e.id]),
						);
						const muscleByName = new Map(
							allMuscleGroups.map((m) => [normalizeKey(m.name), m.id]),
						);
						const weightUnitByName = new Map(
							allWeightUnits.map((u) => [normalizeKey(u.name), u.id]),
						);
						const repUnitByName = new Map(
							allRepUnits.map((u) => [normalizeKey(u.name), u.id]),
						);

						let createdExercises = 0;

						const ensureExercise = async (
							name: string,
							details?: OpenFitJsonExport["customExercises"][number],
						): Promise<string> => {
							const key = normalizeKey(name);
							const existingId = exerciseByName.get(key);
							if (existingId) {
								return existingId;
							}

							const exerciseId = createId();
							const categoryId =
								(details?.category
									? categoryByName.get(normalizeKey(details.category))
									: undefined) ?? defaultCategoryId;
							const equipmentId = details?.equipment
								? (equipmentByName.get(normalizeKey(details.equipment)) ?? null)
								: null;

							await tx.insert(schema.exercises).values({
								id: exerciseId,
								name: name.trim(),
								categoryId,
								equipmentId,
								level: details?.level ?? "beginner",
								force: details?.force ?? null,
								mechanic: details?.mechanic ?? null,
								createdByUserId: userId,
							});

							const primaryMuscleIds = (details?.primaryMuscles ?? [])
								.map((muscleName) => muscleByName.get(normalizeKey(muscleName)))
								.filter((id): id is string => Boolean(id));
							if (primaryMuscleIds.length > 0) {
								await tx.insert(schema.exercisePrimaryMuscles).values(
									primaryMuscleIds.map((muscleGroupId) => ({
										id: createId(),
										exerciseId,
										muscleGroupId,
									})),
								);
							}

							const secondaryMuscleIds = (details?.secondaryMuscles ?? [])
								.map((muscleName) => muscleByName.get(normalizeKey(muscleName)))
								.filter((id): id is string => Boolean(id));
							if (secondaryMuscleIds.length > 0) {
								await tx.insert(schema.exerciseSecondaryMuscles).values(
									secondaryMuscleIds.map((muscleGroupId) => ({
										id: createId(),
										exerciseId,
										muscleGroupId,
									})),
								);
							}

							if (details?.instructions.length) {
								await tx.insert(schema.exerciseInstructions).values(
									details.instructions.map((instruction, index) => ({
										id: createId(),
										exerciseId,
										instruction,
										order: index,
									})),
								);
							}

							exerciseByName.set(key, exerciseId);
							createdExercises += 1;
							return exerciseId;
						};

						if (jsonPayload?.customExercises.length) {
							for (const customEx of jsonPayload.customExercises) {
								await ensureExercise(customEx.name, customEx);
							}
						}

						let importedRoutines = 0;
						if (jsonPayload?.routines.length) {
							for (const routine of jsonPayload.routines) {
								const routineId = nanoid();
								await tx.insert(schema.routines).values({
									id: routineId,
									userId,
									name: routine.name,
									description: routine.description ?? null,
								});

								for (const day of routine.days) {
									const routineDayId = nanoid();
									await tx.insert(schema.routineDays).values({
										id: routineDayId,
										routineId,
										userId,
										description: day.description,
									});

									if (day.weekdays.length > 0) {
										await tx.insert(schema.routineDayWeekdays).values(
											day.weekdays.map((weekday) => ({
												id: nanoid(),
												routineDayId,
												weekday,
											})),
										);
									}

									for (const [groupOrder, group] of day.setGroups.entries()) {
										const setGroupId = nanoid();
										await tx.insert(schema.workoutSetGroups).values({
											id: setGroupId,
											userId,
											routineDayId,
											sessionId: null,
											type: group.type,
											order: groupOrder,
											comment: group.comment ?? null,
										});

										for (const [setOrder, set] of group.sets.entries()) {
											const exerciseId = await ensureExercise(set.exerciseName);
											await tx.insert(schema.workoutSets).values({
												id: nanoid(),
												userId,
												setGroupId,
												exerciseId,
												type: set.type,
												order: setOrder,
												reps: set.reps,
												repetitionUnitId: resolveRepUnitId(
													set.repetitionUnit,
													repUnitByName,
													defaultRepUnitId,
												),
												weight: set.weight,
												weightUnitId: resolveWeightUnitId(
													set.weightUnit,
													weightUnitByName,
													defaultWeightUnitId,
												),
												restTime: set.restTime,
												rpe: set.rpe ?? null,
												completed: false,
											});
										}
									}
								}

								importedRoutines += 1;
							}
						}

						let importedSessions = 0;
						for (const workoutSession of normalizedSessions) {
							const sessionId = nanoid();
							await tx.insert(schema.workoutSessions).values({
								id: sessionId,
								userId,
								name: workoutSession.name,
								notes: workoutSession.notes,
								impression: workoutSession.impression,
								startTime: workoutSession.startTime,
								endTime: workoutSession.endTime,
								templateId: null,
							});

							for (const [
								groupOrder,
								group,
							] of workoutSession.setGroups.entries()) {
								const setGroupId = nanoid();
								await tx.insert(schema.workoutSetGroups).values({
									id: setGroupId,
									userId,
									sessionId,
									routineDayId: null,
									type: group.type,
									order: groupOrder,
									comment: group.comment ?? null,
								});

								for (const [setOrder, set] of group.sets.entries()) {
									const exerciseId = await ensureExercise(set.exerciseName);
									await tx.insert(schema.workoutSets).values({
										id: nanoid(),
										userId,
										setGroupId,
										exerciseId,
										type: set.type,
										order: setOrder,
										reps: set.reps,
										repetitionUnitId: resolveRepUnitId(
											set.repetitionUnit,
											repUnitByName,
											defaultRepUnitId,
										),
										weight: set.weight,
										weightUnitId: resolveWeightUnitId(
											set.weightUnit,
											weightUnitByName,
											defaultWeightUnitId,
										),
										restTime: set.restTime,
										rpe: set.rpe ?? null,
										completed: set.completed,
									});
								}
							}

							importedSessions += 1;
						}

						return {
							importedSessions,
							importedRoutines,
							createdExercises,
						};
					});

					return Response.json(result, { status: 200 });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to import data" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
