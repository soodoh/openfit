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
import { SetGroupTypeEnum, SetTypeEnum } from "@/db/schema/workout-types";
import {
	nonEmptyString,
	nonNegativeInteger,
	requireAtLeastOneField,
	trimmedEnum,
} from "@/lib/request-primitives";
import { MAX_SETS_PER_ADD } from "@/lib/types";

/** The set values that a bulk edit can also give to every set in a set group. */
export const bulkSetValuesShape = {
	reps: nonNegativeInteger.optional(),
	repetitionUnitId: nonEmptyString.optional(),
	weight: number().finite().min(0).optional(),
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
