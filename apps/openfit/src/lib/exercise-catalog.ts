import { createId } from "@paralleldrive/cuid2";
import {
	and,
	asc,
	count,
	eq,
	exists,
	inArray,
	isNotNull,
	isNull,
	like,
	ne,
	or,
	type SQL,
	sql,
} from "drizzle-orm";
import { db } from "@/db";
import { normalizeName } from "@/db/catalog/normalize-name";
import { schema } from "@/db/schema";
import type {
	Exercise as DbExercise,
	ExerciseImage,
	ExerciseLevel,
} from "@/db/schema/exercises";
import { runTransaction, type Transaction } from "@/db/transaction";
import type { AdminPage, CursorPage } from "@/lib/api-types";
import {
	findCatalogIllustration,
	isCatalogImageUrl,
} from "@/lib/catalog-illustrations";
import {
	type AdminExercise,
	type CreateSharedExerciseInput,
	type ExerciseDetail,
	type ExerciseLink,
	type ExerciseScope,
	type ExerciseSummary,
	isArchived,
	serializeAdminExercise,
	serializeExerciseDetail,
	serializeExerciseSummary,
	serializeLink,
	type UpdateSharedExerciseInput,
} from "@/lib/contracts/exercise";
import { withThumbnailUrls } from "@/lib/data-loaders";
import type { AdminPaginationParams } from "@/lib/types";
import { UPLOAD_URL_PREFIX, unlinkOrphanedUploads } from "@/lib/uploads";

export type ExerciseViewer = {
	/** Authenticated user id, or null for anonymous browsing (shared exercises only). */
	userId: string | null;
};

export type ExerciseActor =
	{ role: "admin" } | { role: "user"; userId: string };

export type ExerciseCatalogErrorCode = "NOT_FOUND" | "FORBIDDEN" | "INVALID";

export class ExerciseCatalogError extends Error {
	constructor(
		public readonly code: ExerciseCatalogErrorCode,
		message: string,
	) {
		super(message);
		this.name = "ExerciseCatalogError";
	}
}

const ERROR_STATUS: Record<ExerciseCatalogErrorCode, number> = {
	NOT_FOUND: 404,
	FORBIDDEN: 403,
	INVALID: 400,
};

export function catalogErrorResponse(error: ExerciseCatalogError): Response {
	return Response.json(
		{ error: error.message },
		{ status: ERROR_STATUS[error.code] },
	);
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
	/** Only exercises that a custom, or a shared, exercise can have as its unassisted version. */
	unassistedVersionFor?: ExerciseScope;
	limit?: number;
};

type ExerciseFilterOptions = {
	search?: string;
	equipmentId?: string;
	equipmentIds?: string[];
	level?: ExerciseLevel;
	categoryId?: string;
	primaryMuscleIds?: string[];
	excludeExerciseId?: string;
	unassistedVersionFor?: ExerciseScope;
};

function sharedCatalogCondition(): SQL {
	return isNull(schema.exercises.createdByUserId);
}

/**
 * Archived exercises, whether removed or retired by the catalog, are left out of
 * browsing and pickers. They stay readable by id, and in the admin list, where
 * one can still block deleting its category or equipment.
 */
function activeCatalogCondition(): SQL | undefined {
	return and(
		isNull(schema.exercises.archivedAt),
		isNull(schema.exercises.retiredAt),
	);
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

/**
 * The exercise's stored link, unless the load types of the two don't fit it. It
 * then stays stored, and is back once they do.
 */
export function shownUnassistedVersion<
	T extends Pick<DbExercise, "loadType">,
>(exercise: {
	loadType: DbExercise["loadType"];
	unassistedVersion: T | null;
}): T | null {
	const { loadType, unassistedVersion } = exercise;
	return loadType === "assisted" && unassistedVersion?.loadType !== "assisted"
		? unassistedVersion
		: null;
}

/** Loads the assisted versions the viewer is shown on an exercise that isn't assisted itself. */
function shownAssistedVersions(viewer: ExerciseViewer) {
	return {
		where: and(
			eq(schema.exercises.loadType, "assisted"),
			visibleCatalogCondition(viewer),
		),
		orderBy: [asc(schema.exercises.name), asc(schema.exercises.id)],
	};
}

/**
 * Step: why the actor may not newly link their exercise to `targetId`, or
 * undefined if they may. One they can't use is reported like one that doesn't
 * exist. Links made earlier aren't held to this: a target may since have been
 * archived or made assisted.
 */
function linkProblem(
	tx: Transaction,
	actor: ExerciseActor,
	exercise: { id?: string; loadType?: DbExercise["loadType"] },
	targetId: string,
): ExerciseCatalogError | undefined {
	const target = tx.query.exercises
		.findFirst({
			where: and(
				eq(schema.exercises.id, targetId),
				// An administrator's own custom exercises are no target for a shared one.
				visibleCatalogCondition({ userId: createdByUserIdFor(actor) }),
			),
		})
		.sync();
	if (!target) {
		return new ExerciseCatalogError(
			"NOT_FOUND",
			"Unassisted version not found",
		);
	}
	const invalid = (message: string) =>
		new ExerciseCatalogError("INVALID", message);
	if (exercise.loadType !== "assisted") {
		return invalid("Only an assisted exercise can have an unassisted version");
	}
	if (target.id === exercise.id) {
		return invalid("An exercise can't be its own unassisted version");
	}
	if (target.loadType === "assisted") {
		return invalid("The unassisted version can't be an assisted exercise");
	}
	if (isArchived(target)) {
		return invalid("The unassisted version can't be an archived exercise");
	}
	return undefined;
}

/**
 * Step: links an exercise the actor just created to its unassisted version, or
 * leaves it without one if the link isn't allowed.
 */
export function linkUnassistedVersionIfAllowed(
	tx: Transaction,
	actor: ExerciseActor,
	exercise: { id: string; loadType: DbExercise["loadType"] },
	targetId: string,
): void {
	if (linkProblem(tx, actor, exercise, targetId)) {
		return;
	}
	tx.update(schema.exercises)
		.set({ unassistedVersionId: targetId })
		.where(eq(schema.exercises.id, exercise.id))
		.run();
}

/**
 * An exercise's name as `normalizeName` would give it, for names of the
 * characters the catalog allows: SQLite lowercases only ASCII, and only plain
 * spaces are removed. Change the two together.
 */
const normalizedExerciseName = sql`replace(replace(lower(${schema.exercises.name}), ' ', ''), '-', '')`;

/**
 * Limits a looser match on `search` to the exercises that get one: by alias, and
 * by name ignoring case, hyphens and spaces. Until the switch to the new catalog
 * those are only the ones with a catalog key; the switch removes this condition.
 */
function looseMatch(condition: SQL | undefined): SQL | undefined {
	return and(isNotNull(schema.exercises.catalogKey), condition);
}

/** Whether the exercise's full name is what was searched for. */
function fullNameCondition(search: string): SQL | undefined {
	return or(
		sql`${schema.exercises.name} = ${search} collate nocase`,
		looseMatch(sql`${normalizedExerciseName} = ${normalizeName(search)}`),
	);
}

/** The exercises that a search for `search` finds. */
function searchCondition(search: string): SQL | undefined {
	const byName = like(schema.exercises.name, `%${search}%`);
	const term = normalizeName(search);
	if (!term) {
		return byName;
	}
	// `instr` rather than `like`, so that `%` and `_` are only themselves.
	return or(
		byName,
		looseMatch(
			or(
				sql`instr(${normalizedExerciseName}, ${term})`,
				exists(
					db
						.select({ id: schema.exerciseAliases.id })
						.from(schema.exerciseAliases)
						.where(
							and(
								eq(schema.exerciseAliases.exerciseId, schema.exercises.id),
								sql`instr(${schema.exerciseAliases.normalizedAlias}, ${term})`,
							),
						),
				),
			),
		),
	);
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
	// The same targets that `linkProblem` accepts.
	if (filters.unassistedVersionFor) {
		conditions.push(ne(schema.exercises.loadType, "assisted"));
	}
	if (filters.unassistedVersionFor === "shared") {
		conditions.push(sharedCatalogCondition());
	}
	if (filters.search) {
		conditions.push(searchCondition(filters.search));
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

/**
 * Step: rejects catalog addresses as an exercise's images. They are never
 * stored, so that the illustration follows the installed version.
 */
function rejectCatalogImages(imageUrls: string[] | undefined): void {
	if (imageUrls?.some(isCatalogImageUrl)) {
		throw new ExerciseCatalogError(
			"INVALID",
			"Catalog illustrations can't be saved as an exercise's images",
		);
	}
}

/**
 * The exercise with the URLs of its stored images, as the serializers take them.
 * The catalog's illustration is never one of them.
 */
function withImageUrls<T extends { images: Pick<ExerciseImage, "path">[] }>(
	exercise: T,
): T & { imageUrls: string[] } {
	return {
		...exercise,
		imageUrls: exercise.images.map((image) => image.path),
	};
}

export async function browseExercises(
	viewer: ExerciseViewer,
	params: BrowseExercisesParams = {},
): Promise<CursorPage<ExerciseSummary>> {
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
		with: { primaryMuscles: true },
	});

	const hasMore = exercises.length > limit;
	if (hasMore) {
		exercises = exercises.slice(0, limit);
	}

	const exercisesWithImages = await withThumbnailUrls(exercises);
	return {
		page: exercisesWithImages.map(serializeExerciseSummary),
		isDone: !hasMore,
		continueCursor: hasMore ? String(offset + limit) : null,
	};
}

export async function searchExercises(
	viewer: ExerciseViewer,
	params: SearchExercisesParams = {},
): Promise<ExerciseSummary[]> {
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
		unassistedVersionFor: params.unassistedVersionFor,
	});

	const byName = [asc(schema.exercises.name), asc(schema.exercises.id)];
	const exercises = await db.query.exercises.findMany({
		where,
		// This picker has no other way past the limit, so a full name always comes first.
		orderBy:
			params.unassistedVersionFor && params.search
				? [sql`${fullNameCondition(params.search)} desc`, ...byName]
				: byName,
		limit,
		with: {
			primaryMuscles: true,
		},
	});

	const exercisesWithImages = await withThumbnailUrls(exercises);
	return exercisesWithImages.map(serializeExerciseSummary);
}

export async function getExerciseDetail(
	viewer: ExerciseViewer,
	id: string,
): Promise<ExerciseDetail | null> {
	const exercise = await db.query.exercises.findFirst({
		where: and(eq(schema.exercises.id, id), visibleCatalogCondition(viewer)),
		with: {
			primaryMuscles: true,
			secondaryMuscles: true,
			instructions: { orderBy: asc(schema.exerciseInstructions.order) },
			images: { orderBy: asc(schema.exerciseImages.order) },
			unassistedVersion: true,
			assistedVersions: shownAssistedVersions(viewer),
		},
	});
	if (!exercise) {
		return null;
	}

	const ownsExercise =
		exercise.createdByUserId !== null &&
		exercise.createdByUserId === viewer.userId;
	const { imageUrls: uploads, ...exerciseWithImages } = withImageUrls(exercise);
	const illustration = findCatalogIllustration(exercise.catalogKey);
	return serializeExerciseDetail({
		...exerciseWithImages,
		imageUrls: uploads.length > 0 ? uploads : (illustration?.slides ?? []),
		imageUrl: uploads[0] ?? illustration?.thumbnail,
		unassistedVersion: shownUnassistedVersion(exercise),
		assistedVersions:
			exercise.loadType === "assisted" ? [] : exercise.assistedVersions,
		storedUnassistedVersion: ownsExercise ? exercise.unassistedVersion : null,
	});
}

/**
 * The exercises on the assisted progress chart of `id`, whichever of them it
 * is: the unassisted version, then each assisted version by name. Only links
 * the viewer is shown count. Empty without one, or when the unassisted version
 * isn't a bodyweight exercise.
 */
export async function listAssistedProgressExercises(
	viewer: ExerciseViewer,
	id: string,
): Promise<ExerciseLink[]> {
	const loadVisible = (exerciseId: string) =>
		db.query.exercises.findFirst({
			where: and(
				eq(schema.exercises.id, exerciseId),
				visibleCatalogCondition(viewer),
			),
			with: {
				unassistedVersion: true,
				assistedVersions: shownAssistedVersions(viewer),
			},
		});
	const exercise = await loadVisible(id);
	const target = exercise && shownUnassistedVersion(exercise);
	const unassisted = target ? await loadVisible(target.id) : exercise;
	if (
		unassisted?.loadType !== "bodyweight" ||
		unassisted.assistedVersions.length === 0
	) {
		return [];
	}
	return [unassisted, ...unassisted.assistedVersions].map(serializeLink);
}

export async function listSharedExercisesPage(
	params: AdminPaginationParams,
): Promise<AdminPage<AdminExercise>> {
	const conditions: Array<SQL | undefined> = [sharedCatalogCondition()];
	if (params.search) {
		conditions.push(searchCondition(params.search));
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
			unassistedVersion: true,
		},
		where,
		orderBy: [asc(schema.exercises.name), asc(schema.exercises.id)],
		limit: params.pageSize,
		offset: (params.page - 1) * params.pageSize,
	});

	return {
		items: rows.map((row) =>
			serializeAdminExercise({
				...withImageUrls(row),
				storedUnassistedVersion: row.unassistedVersion,
			}),
		),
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
				sql`coalesce(${schema.exercises.archivedAt}, ${schema.exercises.retiredAt}) asc`,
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
 * images, and returns its id. This and the other writes take the shared input
 * types for both actors: a custom exercise's input is assignable to them, and
 * an import may leave out the level and muscles.
 */
export function insertExercise(
	tx: Transaction,
	actor: ExerciseActor,
	input: CreateSharedExerciseInput,
): string {
	const exerciseId = createId();
	rejectCatalogImages(input.imageUrls);
	if (input.unassistedVersionId) {
		const problem = linkProblem(tx, actor, input, input.unassistedVersionId);
		if (problem) throw problem;
	}

	tx.insert(schema.exercises)
		.values({
			id: exerciseId,
			name: input.name,
			level: input.level ?? "beginner",
			force: input.force ?? null,
			mechanic: input.mechanic ?? null,
			loadType: input.loadType,
			unassistedVersionId: input.unassistedVersionId ?? null,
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
	input: CreateSharedExerciseInput,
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
	input: UpdateSharedExerciseInput,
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

		rejectCatalogImages(input.imageUrls);
		const { unassistedVersionId } = input;
		if (
			unassistedVersionId &&
			unassistedVersionId !== existing.unassistedVersionId
		) {
			const loadType = input.loadType ?? existing.loadType;
			const problem = linkProblem(
				tx,
				actor,
				{ id, loadType },
				unassistedVersionId,
			);
			if (problem) throw problem;
		}

		const updates = {
			...(input.name !== undefined ? { name: input.name } : {}),
			...(input.level !== undefined ? { level: input.level } : {}),
			...(input.force !== undefined ? { force: input.force } : {}),
			...(input.mechanic !== undefined ? { mechanic: input.mechanic } : {}),
			...(input.loadType !== undefined ? { loadType: input.loadType } : {}),
			...(unassistedVersionId !== undefined ? { unassistedVersionId } : {}),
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
		// A built-in one is only hidden: a sync would add a deleted one again, and
		// the links to it would be gone.
		if (setUsingExercise || existing.catalogKey !== null) {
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
