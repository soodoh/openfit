import { type input as Input, object } from "zod";
import {
	ExerciseForceEnum,
	ExerciseLevelEnum,
	ExerciseLoadTypeEnum,
	ExerciseMechanicEnum,
} from "@/db/schema/exercise-types";
import type { Exercise as ExerciseRow } from "@/db/schema/exercises";
import {
	nonEmptyString,
	requireAtLeastOneField,
	trimmedEnum,
} from "@/lib/request-primitives";
import { serializeTimestamp } from "@/lib/serialize-timestamp";
import type { LookupItem } from "@/lib/types";

/** Whether an exercise is a user's own custom one, or shared with everyone. */
export type ExerciseScope = "custom" | "shared";

/** Every field a request can give, in the order a 400 response lists issues. */
const exerciseSchema = object({
	name: nonEmptyString,
	equipmentId: nonEmptyString.nullable(),
	force: trimmedEnum(ExerciseForceEnum).nullable(),
	level: trimmedEnum(ExerciseLevelEnum),
	mechanic: trimmedEnum(ExerciseMechanicEnum).nullable(),
	loadType: trimmedEnum(ExerciseLoadTypeEnum),
	/** Only an assisted exercise can be given one. */
	unassistedVersionId: nonEmptyString.nullable(),
	categoryId: nonEmptyString,
	primaryMuscleIds: nonEmptyString.array(),
	secondaryMuscleIds: nonEmptyString.array(),
	instructions: nonEmptyString.array(),
});

/** A custom exercise has at least one primary muscle. */
const customExerciseSchema = exerciseSchema.extend({
	primaryMuscleIds: exerciseSchema.shape.primaryMuscleIds.min(1),
});

/** A shared exercise can have images. */
const sharedExerciseSchema = exerciseSchema.extend({
	imageUrls: nonEmptyString.array(),
});

export const createCustomExerciseSchema = customExerciseSchema.partial({
	equipmentId: true,
	force: true,
	mechanic: true,
	loadType: true,
	unassistedVersionId: true,
	secondaryMuscleIds: true,
	instructions: true,
});
export type CreateCustomExerciseInput = Input<
	typeof createCustomExerciseSchema
>;

export const updateCustomExerciseSchema = customExerciseSchema
	.partial()
	.refine(requireAtLeastOneField, {
		message: "At least one field must be provided",
	});
export type UpdateCustomExerciseInput = Input<
	typeof updateCustomExerciseSchema
>;

export const createSharedExerciseSchema = sharedExerciseSchema.partial({
	equipmentId: true,
	force: true,
	level: true,
	mechanic: true,
	loadType: true,
	unassistedVersionId: true,
	primaryMuscleIds: true,
	secondaryMuscleIds: true,
	instructions: true,
	imageUrls: true,
});
export type CreateSharedExerciseInput = Input<
	typeof createSharedExerciseSchema
>;

export const updateSharedExerciseSchema = sharedExerciseSchema
	.partial()
	.refine(requireAtLeastOneField, {
		message: "At least one field must be provided",
	});
export type UpdateSharedExerciseInput = Input<
	typeof updateSharedExerciseSchema
>;

type LoadedMuscle = { muscleGroupId: string };
type LoadedNamedMuscle = LoadedMuscle & { muscleGroup: LookupItem };

/** An exercise with its primary muscles and the URL of its first image, if any. */
export type LoadedExerciseSummary = ExerciseRow & {
	primaryMuscles: LoadedMuscle[];
	imageUrl: string | null | undefined;
};

/** An exercise with its muscles, and its instructions and image URLs in order. */
export type LoadedExercise<Muscle = LoadedMuscle> = ExerciseRow & {
	primaryMuscles: Muscle[];
	secondaryMuscles: Muscle[];
	instructions: { instruction: string }[];
	imageUrls: string[];
};

/** A linked exercise, as far as its own link shows it. */
export type LoadedLink = Pick<
	ExerciseRow,
	"id" | "name" | "archivedAt" | "retiredAt"
>;

/** The exercises an exercise is linked with, as far as the viewer may see them. */
export type LoadedLinks = {
	unassistedVersion: LoadedLink | null;
	assistedVersions: LoadedLink[];
	/** Also there while the load types don't fit. Only for the owner of a custom exercise, else null. */
	storedUnassistedVersion: LoadedLink | null;
};

/** A loaded exercise whose category, equipment and muscles are loaded too. */
export type LoadedAdminExercise = LoadedExercise<LoadedNamedMuscle> & {
	equipment: LookupItem | null;
	category: LookupItem;
	storedUnassistedVersion: LoadedLink | null;
};

/** What every response says about the exercise itself. */
function serializeCoreFields(exercise: ExerciseRow) {
	return {
		id: exercise.id,
		name: exercise.name,
		equipmentId: exercise.equipmentId,
		force: exercise.force,
		level: exercise.level,
		mechanic: exercise.mechanic,
		loadType: exercise.loadType,
		categoryId: exercise.categoryId,
	};
}

/** The muscles, instructions and images of an exercise returned in full. */
function serializeContent(exercise: LoadedExercise) {
	return {
		primaryMuscleIds: exercise.primaryMuscles.map(toMuscleGroupId),
		secondaryMuscleIds: exercise.secondaryMuscles.map(toMuscleGroupId),
		instructions: exercise.instructions.map(({ instruction }) => instruction),
		imageUrls: exercise.imageUrls,
	};
}

function toMuscleGroupId({ muscleGroupId }: LoadedMuscle) {
	return muscleGroupId;
}

function serializeLookupItem({ id, name }: LookupItem) {
	return { id, name };
}

/**
 * When the exercise was archived: removed by an administrator or user, or retired
 * by the Exercise catalog. Null while it is in use.
 */
function archivedSince({
	archivedAt,
	retiredAt,
}: Pick<ExerciseRow, "archivedAt" | "retiredAt">): Date | null {
	return archivedAt ?? retiredAt;
}

export function isArchived(
	exercise: Pick<ExerciseRow, "archivedAt" | "retiredAt">,
): boolean {
	return archivedSince(exercise) !== null;
}

export function serializeLink(link: LoadedLink) {
	return { id: link.id, name: link.name, archived: isArchived(link) };
}
export type ExerciseLink = ReturnType<typeof serializeLink>;

/** An exercise's own fields, for any response that contains it. */
export function serializeExerciseFields(exercise: ExerciseRow) {
	const archivedAt = archivedSince(exercise);
	return {
		...serializeCoreFields(exercise),
		createdByUserId: exercise.createdByUserId,
		/** From the Exercise catalog, which gives it a placeholder for a missing picture. */
		builtIn: exercise.catalogKey !== null,
		archivedAt: archivedAt ? serializeTimestamp(archivedAt) : null,
		createdAt: serializeTimestamp(exercise.createdAt),
		updatedAt: serializeTimestamp(exercise.updatedAt),
	};
}

/** An exercise as browsing, search and similar exercises return it. */
export function serializeExerciseSummary(exercise: LoadedExerciseSummary) {
	return {
		...serializeExerciseFields(exercise),
		primaryMuscleIds: exercise.primaryMuscles.map(toMuscleGroupId),
		imageUrl: exercise.imageUrl ?? null,
	};
}
export type ExerciseSummary = ReturnType<typeof serializeExerciseSummary>;

/** An exercise as its own GET returns it. */
export function serializeExerciseDetail(
	exercise: LoadedExercise &
		LoadedLinks &
		Pick<LoadedExerciseSummary, "imageUrl">,
) {
	const { unassistedVersion, assistedVersions, storedUnassistedVersion } =
		exercise;
	return {
		...serializeExerciseFields(exercise),
		...serializeContent(exercise),
		/** The thumbnail, which stands for the exercise; `imageUrls` are full size. */
		imageUrl: exercise.imageUrl ?? null,
		unassistedVersion: unassistedVersion && serializeLink(unassistedVersion),
		assistedVersions: assistedVersions.map(serializeLink),
		/** For the edit form, which keeps a link that is hidden for now. */
		storedUnassistedVersion:
			storedUnassistedVersion && serializeLink(storedUnassistedVersion),
	};
}
export type ExerciseDetail = ReturnType<typeof serializeExerciseDetail>;

/** A shared exercise as the admin list returns it. */
export function serializeAdminExercise(exercise: LoadedAdminExercise) {
	return {
		...serializeCoreFields(exercise),
		...serializeContent(exercise),
		/** From the Exercise catalog, so deleting it only removes it from use. */
		builtIn: exercise.catalogKey !== null,
		/** Deleted by an administrator, but kept and hidden from browsing. */
		removed: exercise.archivedAt !== null,
		/** Hidden the same way, but because the catalog retired it. */
		retired: exercise.retiredAt !== null,
		equipment: exercise.equipment
			? serializeLookupItem(exercise.equipment)
			: null,
		category: serializeLookupItem(exercise.category),
		storedUnassistedVersion:
			exercise.storedUnassistedVersion &&
			serializeLink(exercise.storedUnassistedVersion),
		primaryMuscles: exercise.primaryMuscles.map(({ muscleGroup }) =>
			serializeLookupItem(muscleGroup),
		),
		secondaryMuscles: exercise.secondaryMuscles.map(({ muscleGroup }) =>
			serializeLookupItem(muscleGroup),
		),
	};
}
export type AdminExercise = ReturnType<typeof serializeAdminExercise>;
