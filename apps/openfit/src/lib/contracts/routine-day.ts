import { type input as Input, object } from "zod";
import {
	integerQueryParam,
	nonEmptyString,
	nonNegativeInteger,
	requireAtLeastOneField,
	trimmedStringQueryParam,
} from "@/lib/request-primitives";

const weekdayArraySchema = nonNegativeInteger.max(6).array();

export const routineDaysListQuerySchema = object({
	search: trimmedStringQueryParam,
	limit: integerQueryParam({
		defaultValue: 10,
		min: 1,
		max: 50,
	}),
});

export const createRoutineDaySchema = object({
	routineId: nonEmptyString,
	description: nonEmptyString,
	weekdays: weekdayArraySchema.optional(),
});
export type CreateRoutineDayInput = Input<typeof createRoutineDaySchema>;

export const updateRoutineDaySchema = object({
	description: nonEmptyString.optional(),
	weekdays: weekdayArraySchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateRoutineDayInput = Input<typeof updateRoutineDaySchema>;
