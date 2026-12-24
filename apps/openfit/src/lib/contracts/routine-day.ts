import { type input as Input, object } from "zod";
import type {
	RoutineDay as RoutineDayRow,
	RoutineDayWeekday,
	Routine as RoutineRow,
} from "@/db/schema/routines";
import {
	type LoadedSetGroup,
	serializeSetGroup,
} from "@/lib/contracts/set-group";
import {
	integerQueryParam,
	nonEmptyString,
	nonNegativeInteger,
	requireAtLeastOneField,
	trimmedStringQueryParam,
} from "@/lib/request-primitives";
import { serializeTimestamp } from "@/lib/serialize-timestamp";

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

/** A routine day as the data loaders return it, with its weekday rows. */
export type LoadedRoutineDay = RoutineDayRow & {
	weekdays: Array<Pick<RoutineDayWeekday, "weekday">>;
};

/** A routine day and its weekdays, as the routines response nests it. */
export function serializeNestedRoutineDay(day: LoadedRoutineDay) {
	return {
		id: day.id,
		routineId: day.routineId,
		userId: day.userId,
		description: day.description,
		createdAt: serializeTimestamp(day.createdAt),
		updatedAt: serializeTimestamp(day.updatedAt),
		weekdays: day.weekdays.map(({ weekday }) => weekday),
	};
}

/** A routine's own fields, without its days. */
export function serializeRoutineFields(routine: RoutineRow) {
	return {
		id: routine.id,
		userId: routine.userId,
		name: routine.name,
		description: routine.description,
		createdAt: serializeTimestamp(routine.createdAt),
		updatedAt: serializeTimestamp(routine.updatedAt),
	};
}

type LoadedRoutineDayWithRoutine = LoadedRoutineDay & { routine: RoutineRow };

/** A routine day with its routine and weekdays, as search, create and update return it. */
export function serializeRoutineDay(day: LoadedRoutineDayWithRoutine) {
	return {
		...serializeNestedRoutineDay(day),
		routine: serializeRoutineFields(day.routine),
	};
}
export type RoutineDay = ReturnType<typeof serializeRoutineDay>;

/**
 * A routine day with its full plan, as its GET and every change to its sets or
 * set groups return it. The set groups are in order.
 */
export function serializeRoutineDayDetail(
	day: LoadedRoutineDayWithRoutine & { setGroups: LoadedSetGroup[] },
) {
	return {
		...serializeRoutineDay(day),
		setGroups: day.setGroups.map(serializeSetGroup),
	};
}
export type RoutineDayDetail = ReturnType<typeof serializeRoutineDayDetail>;
