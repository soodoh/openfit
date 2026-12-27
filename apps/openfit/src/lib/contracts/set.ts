import {
	boolean,
	type input as Input,
	literal,
	number,
	object,
	string,
	union,
	enum as zodEnum,
} from "zod";
import type { Exercise } from "@/db/schema/exercises";
import type { RepetitionUnit, WeightUnit } from "@/db/schema/reference";
import { SetGroupTypeEnum, SetTypeEnum } from "@/db/schema/workout-types";
import type { WorkoutSet as WorkoutSetRow } from "@/db/schema/workouts";
import {
	nonEmptyString,
	nonNegativeInteger,
	requireAtLeastOneField,
	trimmedEnum,
} from "@/lib/request-primitives";
import { serializeTimestamp } from "@/lib/serialize-timestamp";
import { SET_VALUE_LIMITS } from "@/lib/set-input";
import { MAX_SETS_PER_ADD } from "@/lib/types";

const { reps: repsLimits, weight: weightLimits } = SET_VALUE_LIMITS;

/** The set values that a bulk edit can also give to every set in a set group. */
export const bulkSetValuesShape = {
	reps: number().int().min(repsLimits.min).max(repsLimits.max).optional(),
	repetitionUnitId: nonEmptyString.optional(),
	weight: number()
		.finite()
		.min(weightLimits.min)
		.max(weightLimits.max)
		.optional(),
	weightUnitId: nonEmptyString.optional(),
	restTime: nonNegativeInteger.optional(),
	rpe: number().finite().min(1).max(10).nullable().optional(),
};

const setValuesShape = {
	type: trimmedEnum(SetTypeEnum).optional(),
	...bulkSetValuesShape,
};

/** One set for `exerciseId`, or one per entry of `exerciseIds`, which may repeat. */
export const createSetSchema = object({
	setGroupId: nonEmptyString,
	exerciseId: nonEmptyString.optional(),
	exerciseIds: nonEmptyString.array().min(1).max(MAX_SETS_PER_ADD).optional(),
	...setValuesShape,
})
	.refine(
		(value) =>
			(value.exerciseId === undefined) !== (value.exerciseIds === undefined),
		{ message: "Give either exerciseId or exerciseIds" },
	)
	.refine(
		({ setGroupId, exerciseId, exerciseIds, ...values }) =>
			(exerciseIds?.length ?? 1) === 1 ||
			Object.values(values).every((value) => value === undefined),
		{ message: "Set values can only be given with a single exercise" },
	);
export type CreateSetInput = Input<typeof createSetSchema>;

export const updateSetSchema = object({
	...setValuesShape,
	completed: boolean().optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateSetInput = Input<typeof updateSetSchema>;

/**
 * A deleted set to put back, as the client held it before the delete. Positions
 * count from 0. The set group's type and comment are used only if it is gone.
 */
export const restoreSetSchema = object({
	owner: object({
		type: union([literal("session"), literal("routineDay")]),
		id: nonEmptyString,
	}),
	setGroup: object({
		id: nonEmptyString,
		type: zodEnum(SetGroupTypeEnum),
		// No length limit: an import can save a longer comment than an edit can.
		comment: string().nullable(),
		position: nonNegativeInteger,
	}),
	set: object(setValuesShape).required().extend({
		id: nonEmptyString,
		exerciseId: nonEmptyString,
		completed: boolean(),
		position: nonNegativeInteger,
	}),
});
export type RestoreSetInput = Input<typeof restoreSetSchema>;

export const reorderSetsSchema = object({
	setGroupId: nonEmptyString,
	setIds: nonEmptyString.array().min(1),
});
export type ReorderSetsInput = Input<typeof reorderSetsSchema>;

/** A set's exercise, with the URL of its first image. */
type LoadedSetExercise = Exercise & { imageUrl: string | null };

/** A set as the data loaders return it. */
export type LoadedSet = WorkoutSetRow & {
	/** Null when the set's user may not see the exercise. */
	exercise: LoadedSetExercise | null;
	repetitionUnit: RepetitionUnit;
	weightUnit: WeightUnit;
};

function serializeSetExercise(exercise: LoadedSetExercise) {
	return {
		id: exercise.id,
		name: exercise.name,
		equipmentId: exercise.equipmentId,
		force: exercise.force,
		level: exercise.level,
		mechanic: exercise.mechanic,
		loadType: exercise.loadType,
		categoryId: exercise.categoryId,
		createdByUserId: exercise.createdByUserId,
		archivedAt: exercise.archivedAt
			? serializeTimestamp(exercise.archivedAt)
			: null,
		createdAt: serializeTimestamp(exercise.createdAt),
		updatedAt: serializeTimestamp(exercise.updatedAt),
		imageUrl: exercise.imageUrl,
	};
}

function serializeSetUnit(unit: RepetitionUnit | WeightUnit) {
	return {
		id: unit.id,
		name: unit.name,
		createdAt: serializeTimestamp(unit.createdAt),
	};
}

/** A set as every workout response returns it. */
export function serializeSet(set: LoadedSet) {
	return {
		id: set.id,
		userId: set.userId,
		setGroupId: set.setGroupId,
		exerciseId: set.exerciseId,
		type: set.type,
		order: set.order,
		reps: set.reps,
		repetitionUnitId: set.repetitionUnitId,
		weight: set.weight,
		weightUnitId: set.weightUnitId,
		restTime: set.restTime,
		rpe: set.rpe,
		completed: set.completed,
		createdAt: serializeTimestamp(set.createdAt),
		updatedAt: serializeTimestamp(set.updatedAt),
		exercise: set.exercise ? serializeSetExercise(set.exercise) : null,
		repetitionUnit: serializeSetUnit(set.repetitionUnit),
		weightUnit: serializeSetUnit(set.weightUnit),
	};
}
export type WorkoutSet = ReturnType<typeof serializeSet>;
