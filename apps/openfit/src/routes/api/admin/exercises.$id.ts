import fs from "node:fs/promises";
import { createId } from "@paralleldrive/cuid2";
import { createFileRoute } from "@tanstack/react-router";
import { eq, like } from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { requireAdmin } from "@/lib/auth-middleware";
import { getStorageConfig } from "@/lib/config";
import { parseJsonBody } from "@/lib/request-helpers";
import { updateAdminExerciseSchema } from "@/lib/request-schemas";
import { resolveUploadPath } from "@/lib/uploads";

const UPLOAD_URL_PREFIX = "/api/uploads/";

function resolveUploadedImagePath(
	uploadsDir: string,
	imageUrl: string,
): string | null {
	if (!imageUrl.startsWith(UPLOAD_URL_PREFIX)) {
		return null;
	}
	return resolveUploadPath(
		uploadsDir,
		imageUrl.slice(UPLOAD_URL_PREFIX.length),
	);
}

async function getExerciseImagePaths(exerciseId: string): Promise<string[]> {
	const images = await db
		.select({ path: schema.exerciseImages.path })
		.from(schema.exerciseImages)
		.where(eq(schema.exerciseImages.exerciseId, exerciseId));
	return images.map((image) => image.path);
}

async function unlinkOrphanedExerciseUploads(
	previousImageUrls: string[],
): Promise<void> {
	const { uploadsDir } = getStorageConfig();
	const candidateFilepaths = new Set(
		previousImageUrls
			.map((imageUrl) => resolveUploadedImagePath(uploadsDir, imageUrl))
			.filter((filepath): filepath is string => filepath !== null),
	);
	if (candidateFilepaths.size === 0) {
		return;
	}
	const remainingImages = await db
		.select({ path: schema.exerciseImages.path })
		.from(schema.exerciseImages)
		.where(like(schema.exerciseImages.path, `${UPLOAD_URL_PREFIX}%`));
	const referencedFilepaths = new Set(
		remainingImages
			.map(({ path }) => resolveUploadedImagePath(uploadsDir, path))
			.filter((filepath): filepath is string => filepath !== null),
	);
	for (const filepath of candidateFilepaths) {
		if (referencedFilepaths.has(filepath)) {
			continue;
		}
		try {
			await fs.unlink(filepath);
		} catch (error) {
			if (
				!(error instanceof Error && "code" in error && error.code === "ENOENT")
			) {
				throw error;
			}
		}
	}
}
export const Route = createFileRoute("/api/admin/exercises/$id")({
	server: {
		handlers: {
			PATCH: async ({
				request,
				params,
			}: {
				request: Request;
				params: Record<string, string>;
			}) => {
				try {
					await requireAdmin(request);
					const { id } = params;
					const body = await parseJsonBody(request, updateAdminExerciseSchema);
					const existing = await db.query.exercises.findFirst({
						where: eq(schema.exercises.id, id),
					});
					if (!existing) {
						return Response.json(
							{ error: "Exercise not found" },
							{ status: 404 },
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
					};
					// Update exercise
					if (Object.keys(updates).length > 0) {
						await db
							.update(schema.exercises)
							.set(updates)
							.where(eq(schema.exercises.id, id));
					}
					// Update primary muscles
					if (body.primaryMuscleIds !== undefined) {
						await db
							.delete(schema.exercisePrimaryMuscles)
							.where(eq(schema.exercisePrimaryMuscles.exerciseId, id));
						if (body.primaryMuscleIds.length > 0) {
							await db.insert(schema.exercisePrimaryMuscles).values(
								body.primaryMuscleIds.map((muscleId: string) => ({
									id: createId(),
									exerciseId: id,
									muscleGroupId: muscleId,
								})),
							);
						}
					}
					// Update secondary muscles
					if (body.secondaryMuscleIds !== undefined) {
						await db
							.delete(schema.exerciseSecondaryMuscles)
							.where(eq(schema.exerciseSecondaryMuscles.exerciseId, id));
						if (body.secondaryMuscleIds.length > 0) {
							await db.insert(schema.exerciseSecondaryMuscles).values(
								body.secondaryMuscleIds.map((muscleId: string) => ({
									id: createId(),
									exerciseId: id,
									muscleGroupId: muscleId,
								})),
							);
						}
					}
					// Update instructions
					if (body.instructions !== undefined) {
						await db
							.delete(schema.exerciseInstructions)
							.where(eq(schema.exerciseInstructions.exerciseId, id));
						if (body.instructions.length > 0) {
							await db.insert(schema.exerciseInstructions).values(
								body.instructions.map((instruction: string, index: number) => ({
									id: createId(),
									exerciseId: id,
									instruction,
									order: index,
								})),
							);
						}
					}
					// Update images
					if (body.imageUrls !== undefined) {
						const previousImageUrls = await getExerciseImagePaths(id);
						await db
							.delete(schema.exerciseImages)
							.where(eq(schema.exerciseImages.exerciseId, id));
						if (body.imageUrls.length > 0) {
							await db.insert(schema.exerciseImages).values(
								body.imageUrls.map((imagePath: string, index: number) => ({
									id: createId(),
									exerciseId: id,
									path: imagePath,
									order: index,
								})),
							);
						}
						await unlinkOrphanedExerciseUploads(previousImageUrls);
					}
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
					await requireAdmin(request);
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
					const previousImageUrls = await getExerciseImagePaths(id);
					// Delete related records first (cascading)
					await db
						.delete(schema.exercisePrimaryMuscles)
						.where(eq(schema.exercisePrimaryMuscles.exerciseId, id));
					await db
						.delete(schema.exerciseSecondaryMuscles)
						.where(eq(schema.exerciseSecondaryMuscles.exerciseId, id));
					await db
						.delete(schema.exerciseInstructions)
						.where(eq(schema.exerciseInstructions.exerciseId, id));
					await db
						.delete(schema.exerciseImages)
						.where(eq(schema.exerciseImages.exerciseId, id));
					// Delete exercise
					await db.delete(schema.exercises).where(eq(schema.exercises.id, id));
					await unlinkOrphanedExerciseUploads(previousImageUrls);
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
