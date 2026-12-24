import { type input as Input, object, string } from "zod";
import type { Routine as RoutineRow } from "@/db/schema/routines";
import {
	type LoadedRoutineDay,
	serializeNestedRoutineDay,
	serializeRoutineFields,
} from "@/lib/contracts/routine-day";
import {
	integerQueryParam,
	nonEmptyString,
	optionalIntegerQueryParam,
	requireAtLeastOneField,
	trimmedStringQueryParam,
} from "@/lib/request-primitives";

export const routinesListQuerySchema = object({
	cursor: optionalIntegerQueryParam({
		min: 0,
	}),
	limit: integerQueryParam({
		defaultValue: 20,
		min: 1,
		max: 100,
	}),
	search: trimmedStringQueryParam,
});

export const createRoutineSchema = object({
	name: nonEmptyString,
	description: string().max(1_000).optional(),
});
export type CreateRoutineInput = Input<typeof createRoutineSchema>;

export const updateRoutineSchema = object({
	name: nonEmptyString.optional(),
	description: string().max(1_000).optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateRoutineInput = Input<typeof updateRoutineSchema>;

/** A routine as the data loaders return it, with its days and their weekday rows. */
export type LoadedRoutine = RoutineRow & { routineDays: LoadedRoutineDay[] };

/** A routine with its days, as every routine response returns it. */
export function serializeRoutine(routine: LoadedRoutine) {
	return {
		...serializeRoutineFields(routine),
		routineDays: routine.routineDays.map(serializeNestedRoutineDay),
	};
}
export type Routine = ReturnType<typeof serializeRoutine>;
