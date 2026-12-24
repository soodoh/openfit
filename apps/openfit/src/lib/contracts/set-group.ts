import { type input as Input, number, object, string } from "zod";
import { SetGroupTypeEnum } from "@/db/schema/workout-types";
import { bulkSetValuesShape } from "@/lib/contracts/set";
import {
	nonEmptyString,
	requireAtLeastOneField,
	trimmedEnum,
} from "@/lib/request-primitives";
import { MAX_SETS_PER_ADD } from "@/lib/types";

const setGroupTypeSchema = trimmedEnum(SetGroupTypeEnum);

export const createSetGroupSchema = object({
	sessionId: nonEmptyString.optional(),
	routineDayId: nonEmptyString.optional(),
	type: setGroupTypeSchema.optional(),
	exerciseId: nonEmptyString,
	numSets: number().int().min(1).max(MAX_SETS_PER_ADD).optional(),
})
	.refine((value) => Boolean(value.sessionId || value.routineDayId), {
		message: "Either sessionId or routineDayId is required",
	})
	.refine((value) => !(value.sessionId && value.routineDayId), {
		message: "Only one of sessionId and routineDayId can be given",
	});
export type CreateSetGroupInput = Input<typeof createSetGroupSchema>;

export const updateSetGroupSchema = object({
	type: setGroupTypeSchema.optional(),
	comment: string().max(1_000).optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateSetGroupInput = Input<typeof updateSetGroupSchema>;

export const replaceExerciseSchema = object({
	exerciseId: nonEmptyString,
});
export type ReplaceExerciseInput = Input<typeof replaceExerciseSchema>;

export const bulkEditSetGroupSchema = object(bulkSetValuesShape).refine(
	requireAtLeastOneField,
	{ message: "At least one field must be provided" },
);
export type BulkEditSetGroupInput = Input<typeof bulkEditSetGroupSchema>;

export const reorderSetGroupsSchema = object({
	setGroupIds: nonEmptyString.array().min(1),
});
export type ReorderSetGroupsInput = Input<typeof reorderSetGroupsSchema>;
