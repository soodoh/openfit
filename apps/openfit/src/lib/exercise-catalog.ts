import { createId } from "@paralleldrive/cuid2";
import {
	and,
	asc,
	count,
	eq,
	exists,
	inArray,
	isNull,
	like,
	ne,
	or,
	type SQL,
} from "drizzle-orm";
import { db } from "@/db";
import { schema } from "@/db/schema";
import type {
	Exercise as DbExercise,
	ExerciseForce,
	ExerciseImage,
	ExerciseLevel,
	ExerciseLoadType,
	ExerciseMechanic,
	ExercisePrimaryMuscle,
	ExerciseSecondaryMuscle,
} from "@/db/schema/exercises";
import type {
	Category as DbCategory,
	Equipment as DbEquipment,
	MuscleGroup as DbMuscleGroup,
} from "@/db/schema/reference";
import { runTransaction, type Transaction } from "@/db/transaction";
import { withFirstExerciseImageUrls } from "@/lib/data-loaders";
import type {
	AdminExerciseWithRelations,
	AdminPaginationParams,
	PaginatedResponse,
} from "@/lib/types";
import { UPLOAD_URL_PREFIX, unlinkOrphanedUploads } from "@/lib/uploads";

export type ExerciseViewer = {
	/** Authenticated user id, or null for anonymous browsing (shared exercises only). */
	userId: string | null;
};

export type ExerciseActor =
	{ role: "admin" } | { role: "user"; userId: string };

export type ExerciseCatalogErrorCode = "NOT_FOUND" | "FORBIDDEN";

export class ExerciseCatalogError extends Error {
	constructor(
		public readonly code: ExerciseCatalogErrorCode,
		message: string,
	) {
		super(message);
		this.name = "ExerciseCatalogError";
	}
}

export type ExerciseWriteOptions = {
	/** Optional uploads directory override for orphan pruning (defaults to getStorageConfig().uploadsDir). */
	uploadsDir?: string;
};

export type BrowseExercisesParams = {
	cursor?: number;
	limit?: number;
	search?: string;
	equipmentId?: string;
	equipmentIds?: string[];
	level?: ExerciseLevel;
	categoryId?: string;
	primaryMuscleId?: string;
};

export type SearchExercisesParams = {
	search?: string;
	equipmentIds?: string[];
	/** Require at least one matching primary muscle. Omit for any; empty array matches nothing without querying. */
	primaryMuscleIds?: string[];
	excludeExerciseId?: string;
	limit?: number;
};

export type CreateExerciseInput = {
	name: string;
	categoryId: string;
	level?: ExerciseLevel;
	equipmentId?: string | null;
	force?: ExerciseForce | null;
	mechanic?: ExerciseMechanic | null;
	loadType?: ExerciseLoadType;
	primaryMuscleIds?: string[];
	secondaryMuscleIds?: string[];
	instructions?: string[];
	imageUrls?: string[];
};

export type UpdateExerciseInput = {
	name?: string;
	categoryId?: string;
	level?: ExerciseLevel;
	equipmentId?: string | null;
	force?: ExerciseForce | null;
	mechanic?: ExerciseMechanic | null;
	loadType?: ExerciseLoadType;
	primaryMuscleIds?: string[];
	secondaryMuscleIds?: string[];
	instructions?: string[];
	imageUrls?: string[];
};

export type ExerciseBrowseItem = DbExercise & {
	equipment: DbEquipment | null;
	category: DbCategory | null;
	primaryMuscles: Array<ExercisePrimaryMuscle & { muscleGroup: DbMuscleGroup }>;
	imageUrl: string | undefined;
	primaryMuscleIds: string[];
	secondaryMuscleIds: string[];
};

export type ExerciseBrowsePage = {
	page: ExerciseBrowseItem[];
	isDone: boolean;
	continueCursor: string | null;
};

export type ExerciseSearchResult = DbExercise & {
	primaryMuscles: ExercisePrimaryMuscle[];
	imageUrl: string | undefined;
	primaryMuscleIds: string[];
};

export type ExerciseDetailResult = DbExercise & {
	equipment: DbEquipment | null;
	category: DbCategory | null;
	primaryMuscles: Array<ExercisePrimaryMuscle & { muscleGroup: DbMuscleGroup }>;
	secondaryMuscles: Array<
		ExerciseSecondaryMuscle & { muscleGroup: DbMuscleGroup }
	>;
	instructions: string[];
	images: ExerciseImage[];
	primaryMuscleIds: string[];
	secondaryMuscleIds: string[];
	imageUrls: string[];
};

type ExerciseFilterOptions = {
	search?: string;
	equipmentId?: string;
	equipmentIds?: string[];
	level?: ExerciseLevel;
	categoryId?: string;
	primaryMuscleIds?: string[];
	excludeExerciseId?: string;
};

function sharedCatalogCondition(): SQL {
	return isNull(schema.exercises.createdByUserId);
}

/**
 * Archived exercises are left out of browsing and pickers. They stay readable by
 * id, and in the admin list, where one can still block deleting its category or
 * equipment.
 */
function activeCatalogCondition(): SQL {
	return isNull(schema.exercises.archivedAt);
}

function visibleCatalogCondition(viewer: ExerciseViewer): SQL | undefined {
	if (viewer.userId) {
		return or(
			sharedCatalogCondition(),
			eq(schema.exercises.createdByUserId, viewer.userId),
		);
	}
	return sharedCatalogCondition();
}

/**
 * `isExerciseVisible` for an exercise that is already loaded, so that a read can
 * hide one the viewer may not see. The same rule as `visibleCatalogCondition`.
 */
export function isLoadedExerciseVisible(
	viewer: ExerciseViewer,
	{ createdByUserId }: Pick<DbExercise, "createdByUserId">,
): boolean {
	return createdByUserId === null || createdByUserId === viewer.userId;
}

/**
 * Whether the viewer may use the exercise: it is shared or their own custom
 * exercise. Archived ones pass, deliberately: pickers hide them, but a request
 * that names one by id is not rejected, so existing workouts and routines keep
 * working.
 */
export function isExerciseVisible(
	tx: Transaction,
	viewer: ExerciseViewer,
	id: string,
): boolean {
	const exercise = tx.query.exercises
		.findFirst({
			columns: { id: true },
			where: and(eq(schema.exercises.id, id), visibleCatalogCondition(viewer)),
		})
		.sync();
	return exercise !== undefined;
}

function buildExerciseFilterCondition(
	viewer: ExerciseViewer,
	filters: ExerciseFilterOptions,
): SQL | undefined {
	const conditions: Array<SQL | undefined> = [
		visibleCatalogCondition(viewer),
		activeCatalogCondition(),
	];

	if (filters.equipmentId) {
		conditions.push(eq(schema.exercises.equipmentId, filters.equipmentId));
	}
	if (filters.equipmentIds && filters.equipmentIds.length > 0) {
		conditions.push(
			or(
				isNull(schema.exercises.equipmentId),
				inArray(schema.exercises.equipmentId, filters.equipmentIds),
			),
		);
	}
	if (filters.level) {
		conditions.push(eq(schema.exercises.level, filters.level));
	}
	if (filters.categoryId) {
		conditions.push(eq(schema.exercises.categoryId, filters.categoryId));
	}
	if (filters.primaryMuscleIds && filters.primaryMuscleIds.length > 0) {
		conditions.push(
			exists(
				db
					.select({ id: schema.exercisePrimaryMuscles.id })
					.from(schema.exercisePrimaryMuscles)
					.where(
						and(
							eq(schema.exercisePrimaryMuscles.exerciseId, schema.exercises.id),
							inArray(
								schema.exercisePrimaryMuscles.muscleGroupId,
								filters.primaryMuscleIds,
							),
						),
					),
			),
		);
	}
	if (filters.excludeExerciseId) {
		conditions.push(ne(schema.exercises.id, filters.excludeExerciseId));
	}
	if (filters.search) {
		conditions.push(like(schema.exercises.name, `%${filters.search}%`));
	}

	return and(...conditions);
}

async function pruneOrphanedExerciseUploads(
	previousImageUrls: string[],
	options?: ExerciseWriteOptions,
): Promise<void> {
	if (!previousImageUrls.some((url) => url.startsWith(UPLOAD_URL_PREFIX))) {
		return;
	}
	const remainingImages = await db
		.select({ path: schema.exerciseImages.path })
		.from(schema.exerciseImages)
		.where(like(schema.exerciseImages.path, `${UPLOAD_URL_PREFIX}%`));
	await unlinkOrphanedUploads(
		previousImageUrls,
		remainingImages.map((image) => image.path),
		options,
	);
}

export async function browseExercises(
	viewer: ExerciseViewer,
	params: BrowseExercisesParams = {},
): Promise<ExerciseBrowsePage> {
	const limit = params.limit ?? 20;
	const offset = params.cursor ?? 0;
	const where = buildExerciseFilterCondition(viewer, {
		search: params.search,
		equipmentId: params.equipmentId,
		equipmentIds: params.equipmentIds,
		level: params.level,
		categoryId: params.categoryId,
		primaryMuscleIds: params.primaryMuscleId
			? [params.primaryMuscleId]
			: undefined,
	});

	let exercises = await db.query.exercises.findMany({
		where,
		orderBy: [asc(schema.exercises.name), asc(schema.exercises.id)],
		limit: limit + 1,
		offset,
		with: {
			equipment: true,
			category: true,
			primaryMuscles: {
				with: {
					muscleGroup: true,
				},
			},
		},
	});

	const hasMore = exercises.length > limit;
	if (hasMore) {
		exercises = exercises.slice(0, limit);
	}

	const exercisesWithImages = await withFirstExerciseImageUrls(exercises);
	const page: ExerciseBrowseItem[] = exercisesWithImages.map((exercise) => ({
		...exercise,
		primaryMuscleIds: exercise.primaryMuscles.map((pm) => pm.muscleGroupId),
		secondaryMuscleIds: [],
	}));

	return {
		page,
		isDone: !hasMore,
		continueCursor: hasMore ? String(offset + limit) : null,
	};
}

export async function searchExercises(
	viewer: ExerciseViewer,
	params: SearchExercisesParams = {},
): Promise<ExerciseSearchResult[]> {
	if (
		params.primaryMuscleIds !== undefined &&
		params.primaryMuscleIds.length === 0
	) {
		return [];
	}

	const limit = params.limit ?? 20;
	const where = buildExerciseFilterCondition(viewer, {
		search: params.search,
		equipmentIds: params.equipmentIds,
		primaryMuscleIds: params.primaryMuscleIds,
		excludeExerciseId: params.excludeExerciseId,
	});

	const exercises = await db.query.exercises.findMany({
		where,
		orderBy: [asc(schema.exercises.name), asc(schema.exercises.id)],
		limit,
		with: {
			primaryMuscles: true,
		},
	});

	const exercisesWithImages = await withFirstExerciseImageUrls(exercises);
	return exercisesWithImages.map((exercise) => ({
		...exercise,
		primaryMuscleIds: exercise.primaryMuscles.map((pm) => pm.muscleGroupId),
	}));
}

export async function getExerciseDetail(
	viewer: ExerciseViewer,
	id: string,
): Promise<ExerciseDetailResult | null> {
	const exercise = await db.query.exercises.findFirst({
		where: and(eq(schema.exercises.id, id), visibleCatalogCondition(viewer)),
		with: {
			equipment: true,
			category: true,
			primaryMuscles: { with: { muscleGroup: true } },
			secondaryMuscles: { with: { muscleGroup: true } },
			instructions: { orderBy: asc(schema.exerciseInstructions.order) },
			images: { orderBy: asc(schema.exerciseImages.order) },
		},
	});
	if (!exercise) {
		return null;
	}

	return {
		...exercise,
		primaryMuscleIds: exercise.primaryMuscles.map((pm) => pm.muscleGroupId),
		secondaryMuscleIds: exercise.secondaryMuscles.map((sm) => sm.muscleGroupId),
		instructions: exercise.instructions.map((item) => item.instruction),
		imageUrls: exercise.images.map((image) => image.path),
	};
}

export async function listSharedExercisesPage(
	params: AdminPaginationParams,
): Promise<PaginatedResponse<AdminExerciseWithRelations>> {
	const conditions: Array<SQL | undefined> = [sharedCatalogCondition()];
	if (params.search) {
		conditions.push(like(schema.exercises.name, `%${params.search}%`));
	}
	const where = and(...conditions);

	const [totalResult] = await db
		.select({ count: count() })
		.from(schema.exercises)
		.where(where);

	const rows = await db.query.exercises.findMany({
		with: {
			equipment: true,
			category: true,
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
				orderBy: [asc(schema.exerciseInstructions.order)],
			},
			images: {
				orderBy: [asc(schema.exerciseImages.order)],
			},
		},
		where,
		orderBy: [asc(schema.exercises.name), asc(schema.exercises.id)],
		limit: params.pageSize,
		offset: (params.page - 1) * params.pageSize,
	});

	const items: AdminExerciseWithRelations[] = rows.map((ex) => ({
		id: ex.id,
		name: ex.name,
		level: ex.level,
		force: ex.force,
		mechanic: ex.mechanic,
		loadType: ex.loadType,
		equipmentId: ex.equipmentId,
		categoryId: ex.categoryId,
		primaryMuscleIds: ex.primaryMuscles.map((pm) => pm.muscleGroupId),
		secondaryMuscleIds: ex.secondaryMuscles.map((sm) => sm.muscleGroupId),
		instructions: ex.instructions.map((item) => item.instruction),
		imageUrls: ex.images.map((image) => image.path),
		archived: ex.archivedAt !== null,
		equipment: ex.equipment
			? { id: ex.equipment.id, name: ex.equipment.name }
			: null,
		category: ex.category
			? { id: ex.category.id, name: ex.category.name }
			: null,
		primaryMuscles: ex.primaryMuscles.map((pm) => ({
			id: pm.muscleGroup.id,
			name: pm.muscleGroup.name,
		})),
		secondaryMuscles: ex.secondaryMuscles.map((sm) => ({
			id: sm.muscleGroup.id,
			name: sm.muscleGroup.name,
		})),
	}));

	return {
		items,
		total: totalResult?.count ?? 0,
		page: params.page,
		pageSize: params.pageSize,
	};
}

/**
 * Step: every exercise the viewer can use, active before archived, with active
 * shared exercises before active custom ones. Takes the current transaction,
 * so an import can match names and add exercises in one.
 */
export function listVisibleExerciseNames(
	tx: Transaction,
	viewer: ExerciseViewer,
): Array<{ id: string; name: string }> {
	return (
		tx
			.select({ id: schema.exercises.id, name: schema.exercises.name })
			.from(schema.exercises)
			.where(visibleCatalogCondition(viewer))
			// SQLite sorts NULL first.
			.orderBy(
				asc(schema.exercises.archivedAt),
				asc(schema.exercises.createdByUserId),
			)
			.all()
	);
}

/** Shared exercises, which administrators create, have no owner. */
function createdByUserIdFor(actor: ExerciseActor): string | null {
	return actor.role === "user" ? actor.userId : null;
}

/**
 * Step: inserts an exercise with its muscles, instructions and, for admins,
 * images, and returns its id.
 */
export function insertExercise(
	tx: Transaction,
	actor: ExerciseActor,
	input: CreateExerciseInput,
): string {
	const exerciseId = createId();

	tx.insert(schema.exercises)
		.values({
			id: exerciseId,
			name: input.name,
			level: input.level ?? "beginner",
			force: input.force ?? null,
			mechanic: input.mechanic ?? null,
			loadType: input.loadType,
			equipmentId: input.equipmentId ?? null,
			categoryId: input.categoryId,
			createdByUserId: createdByUserIdFor(actor),
		})
		.run();

	if (input.primaryMuscleIds?.length) {
		tx.insert(schema.exercisePrimaryMuscles)
			.values(
				input.primaryMuscleIds.map((muscleGroupId) => ({
					id: createId(),
					exerciseId,
					muscleGroupId,
				})),
			)
			.run();
	}

	if (input.secondaryMuscleIds?.length) {
		tx.insert(schema.exerciseSecondaryMuscles)
			.values(
				input.secondaryMuscleIds.map((muscleGroupId) => ({
					id: createId(),
					exerciseId,
					muscleGroupId,
				})),
			)
			.run();
	}

	if (input.instructions?.length) {
		tx.insert(schema.exerciseInstructions)
			.values(
				input.instructions.map((instruction, order) => ({
					id: createId(),
					exerciseId,
					instruction,
					order,
				})),
			)
			.run();
	}

	if (actor.role === "admin" && input.imageUrls?.length) {
		tx.insert(schema.exerciseImages)
			.values(
				input.imageUrls.map((imagePath, order) => ({
					id: createId(),
					exerciseId,
					path: imagePath,
					order,
				})),
			)
			.run();
	}

	return exerciseId;
}

export async function createExercise(
	actor: ExerciseActor,
	input: CreateExerciseInput,
): Promise<{ id: string; name: string; createdByUserId: string | null }> {
	return {
		id: runTransaction((tx) => insertExercise(tx, actor, input)),
		name: input.name,
		createdByUserId: createdByUserIdFor(actor),
	};
}

export async function updateExercise(
	actor: ExerciseActor,
	id: string,
	input: UpdateExerciseInput,
	options?: ExerciseWriteOptions,
): Promise<void> {
	const previousImageUrls = runTransaction((tx) => {
		const targetWhere =
			actor.role === "admin"
				? and(eq(schema.exercises.id, id), sharedCatalogCondition())
				: eq(schema.exercises.id, id);

		const existing = tx.query.exercises
			.findFirst({ where: targetWhere })
			.sync();
		if (!existing) {
			throw new ExerciseCatalogError("NOT_FOUND", "Exercise not found");
		}
		if (actor.role === "user" && existing.createdByUserId !== actor.userId) {
			throw new ExerciseCatalogError(
				"FORBIDDEN",
				"You can only edit your own custom exercises",
			);
		}

		const updates = {
			...(input.name !== undefined ? { name: input.name } : {}),
			...(input.level !== undefined ? { level: input.level } : {}),
			...(input.force !== undefined ? { force: input.force } : {}),
			...(input.mechanic !== undefined ? { mechanic: input.mechanic } : {}),
			...(input.loadType !== undefined ? { loadType: input.loadType } : {}),
			...(input.equipmentId !== undefined
				? { equipmentId: input.equipmentId }
				: {}),
			...(input.categoryId !== undefined
				? { categoryId: input.categoryId }
				: {}),
			updatedAt: new Date(),
		};

		tx.update(schema.exercises).set(updates).where(targetWhere).run();

		if (input.primaryMuscleIds !== undefined) {
			tx.delete(schema.exercisePrimaryMuscles)
				.where(eq(schema.exercisePrimaryMuscles.exerciseId, id))
				.run();
			if (input.primaryMuscleIds.length > 0) {
				tx.insert(schema.exercisePrimaryMuscles)
					.values(
						input.primaryMuscleIds.map((muscleGroupId) => ({
							id: createId(),
							exerciseId: id,
							muscleGroupId,
						})),
					)
					.run();
			}
		}

		if (input.secondaryMuscleIds !== undefined) {
			tx.delete(schema.exerciseSecondaryMuscles)
				.where(eq(schema.exerciseSecondaryMuscles.exerciseId, id))
				.run();
			if (input.secondaryMuscleIds.length > 0) {
				tx.insert(schema.exerciseSecondaryMuscles)
					.values(
						input.secondaryMuscleIds.map((muscleGroupId) => ({
							id: createId(),
							exerciseId: id,
							muscleGroupId,
						})),
					)
					.run();
			}
		}

		if (input.instructions !== undefined) {
			tx.delete(schema.exerciseInstructions)
				.where(eq(schema.exerciseInstructions.exerciseId, id))
				.run();
			if (input.instructions.length > 0) {
				tx.insert(schema.exerciseInstructions)
					.values(
						input.instructions.map((instruction, order) => ({
							id: createId(),
							exerciseId: id,
							instruction,
							order,
						})),
					)
					.run();
			}
		}

		let capturedImageUrls: string[] = [];
		if (actor.role === "admin" && input.imageUrls !== undefined) {
			const existingImages = tx
				.select({ path: schema.exerciseImages.path })
				.from(schema.exerciseImages)
				.where(eq(schema.exerciseImages.exerciseId, id))
				.all();
			capturedImageUrls = existingImages.map((image) => image.path);
			tx.delete(schema.exerciseImages)
				.where(eq(schema.exerciseImages.exerciseId, id))
				.run();
			if (input.imageUrls.length > 0) {
				tx.insert(schema.exerciseImages)
					.values(
						input.imageUrls.map((imagePath, order) => ({
							id: createId(),
							exerciseId: id,
							path: imagePath,
							order,
						})),
					)
					.run();
			}
		}

		return capturedImageUrls;
	});

	await pruneOrphanedExerciseUploads(previousImageUrls, options);
}

/**
 * Deletes an exercise that no workout set uses. One that a session or routine
 * still uses is archived instead: it leaves browsing and pickers, and the sets
 * that use it keep working.
 */
export async function deleteExercise(
	actor: ExerciseActor,
	id: string,
	options?: ExerciseWriteOptions,
): Promise<void> {
	const previousImageUrls = runTransaction((tx) => {
		const targetWhere =
			actor.role === "admin"
				? and(eq(schema.exercises.id, id), sharedCatalogCondition())
				: eq(schema.exercises.id, id);

		const existing = tx.query.exercises
			.findFirst({ where: targetWhere })
			.sync();
		if (!existing) {
			throw new ExerciseCatalogError("NOT_FOUND", "Exercise not found");
		}
		if (actor.role === "user" && existing.createdByUserId !== actor.userId) {
			throw new ExerciseCatalogError(
				"FORBIDDEN",
				"You can only delete your own custom exercises",
			);
		}

		const setUsingExercise = tx.query.workoutSets
			.findFirst({
				columns: { id: true },
				where: eq(schema.workoutSets.exerciseId, id),
			})
			.sync();
		if (setUsingExercise) {
			if (!existing.archivedAt) {
				tx.update(schema.exercises)
					.set({ archivedAt: new Date() })
					.where(targetWhere)
					.run();
			}
			return [];
		}

		const existingImages = tx
			.select({ path: schema.exerciseImages.path })
			.from(schema.exerciseImages)
			.where(eq(schema.exerciseImages.exerciseId, id))
			.all();

		tx.delete(schema.exercisePrimaryMuscles)
			.where(eq(schema.exercisePrimaryMuscles.exerciseId, id))
			.run();
		tx.delete(schema.exerciseSecondaryMuscles)
			.where(eq(schema.exerciseSecondaryMuscles.exerciseId, id))
			.run();
		tx.delete(schema.exerciseInstructions)
			.where(eq(schema.exerciseInstructions.exerciseId, id))
			.run();
		tx.delete(schema.exerciseImages)
			.where(eq(schema.exerciseImages.exerciseId, id))
			.run();
		tx.delete(schema.exercises).where(targetWhere).run();

		return existingImages.map((image) => image.path);
	});

	await pruneOrphanedExerciseUploads(previousImageUrls, options);
}
