import { createId } from "@paralleldrive/cuid2";
import { createFileRoute } from "@tanstack/react-router";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { getOptionalSession, requireAuth } from "@/lib/auth-middleware";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateUserExerciseSchema } from "@/lib/request-schemas";

export const Route = createFileRoute("/api/exercises/$id")({
	server: {
		handlers: {
			GET: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				const session = await getOptionalSession(request);
				const { id } = params;
				const exercise = await db.query.exercises.findFirst({
					where: eq(schema.exercises.id, id),
					with: {
						equipment: true,
						category: true,
						primaryMuscles: { with: { muscleGroup: true } },
						secondaryMuscles: { with: { muscleGroup: true } },
						instructions: { orderBy: asc(schema.exerciseInstructions.order) },
						images: { orderBy: asc(schema.exerciseImages.order) },
					},
				});
				if (
					!exercise ||
					(exercise.createdByUserId !== null &&
						exercise.createdByUserId !== undefined &&
						exercise.createdByUserId !== session?.user.id)
				) {
					return Response.json(
						{ error: "Exercise not found" },
						{ status: 404 },
					);
				}
				const result = {
					...exercise,
					primaryMuscleIds: exercise.primaryMuscles.map(
						(pm) => pm.muscleGroupId,
					),
					secondaryMuscleIds: exercise.secondaryMuscles.map(
						(sm) => sm.muscleGroupId,
					),
					instructions: exercise.instructions.map((i) => i.instruction),
					imageUrls: exercise.images.map((img) => img.path),
				};
				return Response.json(result);
			},
			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					const session = await requireAuth(request);
					const { id } = params;
					const body = await parseJsonBody(request, updateUserExerciseSchema);
					const existing = await db.query.exercises.findFirst({
						where: eq(schema.exercises.id, id),
					});
					if (!existing) {
						return Response.json(
							{ error: "Exercise not found" },
							{ status: 404 },
						);
					}
					if (existing.createdByUserId !== session.user.id) {
						return Response.json(
							{ error: "You can only edit your own custom exercises" },
							{ status: 403 },
						);
					}
					const updates = {
						...(body.name !== undefined ? { name: body.name } : {}),
						...(body.level !== undefined ? { level: body.level } : {}),
						...(body.force !== undefined ? { force: body.force } : {}),
						...(body.mechanic !== undefined ? { mechanic: body.mechanic } : {}),
						...(body.equipmentId !== undefined
							? { equipmentId: body.equipmentId }
							: {}),
						...(body.categoryId !== undefined
							? { categoryId: body.categoryId }
							: {}),
						updatedAt: new Date(),
					};
					await db.transaction(async (tx) => {
						await tx
							.update(schema.exercises)
							.set(updates)
							.where(eq(schema.exercises.id, id));

						if (body.primaryMuscleIds !== undefined) {
							await tx
								.delete(schema.exercisePrimaryMuscles)
								.where(eq(schema.exercisePrimaryMuscles.exerciseId, id));
							await tx.insert(schema.exercisePrimaryMuscles).values(
								body.primaryMuscleIds.map((muscleId) => ({
									id: createId(),
									exerciseId: id,
									muscleGroupId: muscleId,
								})),
							);
						}

						if (body.secondaryMuscleIds !== undefined) {
							await tx
								.delete(schema.exerciseSecondaryMuscles)
								.where(eq(schema.exerciseSecondaryMuscles.exerciseId, id));
							if (body.secondaryMuscleIds.length > 0) {
								await tx.insert(schema.exerciseSecondaryMuscles).values(
									body.secondaryMuscleIds.map((muscleId) => ({
										id: createId(),
										exerciseId: id,
										muscleGroupId: muscleId,
									})),
								);
							}
						}

						if (body.instructions !== undefined) {
							await tx
								.delete(schema.exerciseInstructions)
								.where(eq(schema.exerciseInstructions.exerciseId, id));
							if (body.instructions.length > 0) {
								await tx.insert(schema.exerciseInstructions).values(
									body.instructions.map((instruction, index) => ({
										id: createId(),
										exerciseId: id,
										instruction,
										order: index,
									})),
								);
							}
						}
					});

					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to update exercise" },
						{ status: 500 },
					);
				}
			},
			DELETE: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					const session = await requireAuth(request);
					const { id } = params;
					const existing = await db.query.exercises.findFirst({
						where: eq(schema.exercises.id, id),
					});
					if (!existing) {
						return Response.json(
							{ error: "Exercise not found" },
							{ status: 404 },
						);
					}
					if (existing.createdByUserId !== session.user.id) {
						return Response.json(
							{ error: "You can only delete your own custom exercises" },
							{ status: 403 },
						);
					}
					await db.transaction(async (tx) => {
						await tx
							.delete(schema.exercisePrimaryMuscles)
							.where(eq(schema.exercisePrimaryMuscles.exerciseId, id));
						await tx
							.delete(schema.exerciseSecondaryMuscles)
							.where(eq(schema.exerciseSecondaryMuscles.exerciseId, id));
						await tx
							.delete(schema.exerciseInstructions)
							.where(eq(schema.exerciseInstructions.exerciseId, id));
						await tx
							.delete(schema.exerciseImages)
							.where(eq(schema.exerciseImages.exerciseId, id));
						await tx
							.delete(schema.exercises)
							.where(eq(schema.exercises.id, id));
					});
					return Response.json({ success: true });
				} catch (error) {
					if (error instanceof Response) {
						return error;
					}
					return Response.json(
						{ error: "Failed to delete exercise" },
						{ status: 500 },
					);
				}
			},
		},
	},
});

export default Route;
