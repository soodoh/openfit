import {
	discriminatedUnion,
	type input as Input,
	literal,
	number,
	object,
	string,
} from "zod";
import type { WorkoutSession } from "@/db/schema/workouts";
import { serializeTimestamp } from "@/lib/api-serializers";
import {
	nonEmptyString,
	optionalIntegerQueryParam,
	requireAtLeastOneField,
} from "@/lib/request-primitives";

const sessionTimestampSchema = number().finite().or(nonEmptyString);
const sessionImpressionSchema = number().int().min(1).max(5);
const timestampQueryParam = optionalIntegerQueryParam({ min: 0 });

export const createSessionSchema = object({
	name: nonEmptyString.optional(),
	notes: string().max(5_000).optional(),
	startTime: sessionTimestampSchema.optional(),
	endTime: sessionTimestampSchema.optional(),
	impression: sessionImpressionSchema.optional(),
	templateId: nonEmptyString.optional(),
});
export type CreateSessionInput = Input<typeof createSessionSchema>;

export const updateSessionSchema = object({
	name: nonEmptyString.optional(),
	notes: string().max(5_000).optional(),
	impression: sessionImpressionSchema.optional(),
	startTime: sessionTimestampSchema.optional(),
	endTime: sessionTimestampSchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateSessionInput = Input<typeof updateSessionSchema>;

/** The latest time a JavaScript `Date` can hold, in milliseconds. */
const MAX_TIMESTAMP = 8_640_000_000_000_000;

export const finishSessionSchema = object({
	endTime: number().int().positive().max(MAX_TIMESTAMP),
	notes: string().max(5_000),
	/** Left out, the rating stays as it was; `null` clears it. */
	impression: sessionImpressionSchema.nullable().optional(),
	/** What to do with the workout's plan besides finishing: nothing by default. */
	routine: discriminatedUnion("action", [
		/** Replace the plan of the routine day the session came from. */
		object({ action: literal("update") }),
		/** Save the plan as a new routine. A blank name falls back to the session's. */
		object({
			action: literal("create"),
			name: string().optional(),
		}),
	]).optional(),
});
export type FinishSessionInput = Input<typeof finishSessionSchema>;

export const sessionListQuerySchema = object({
	startDate: timestampQueryParam,
	endDate: timestampQueryParam,
}).refine(
	(value) =>
		(value.startDate === undefined && value.endDate === undefined) ||
		(value.startDate !== undefined && value.endDate !== undefined),
	{
		message: "startDate and endDate must be provided together",
		path: ["startDate"],
	},
);

/** A session as the date-range list returns it, for the Logs calendar. */
export function serializeSessionSummary(session: WorkoutSession) {
	return {
		id: session.id,
		createdAt: serializeTimestamp(session.createdAt),
		name: session.name,
		startTime: serializeTimestamp(session.startTime),
		endTime: session.endTime ? serializeTimestamp(session.endTime) : null,
		impression: session.impression,
		notes: session.notes,
	};
}
export type WorkoutSessionSummary = ReturnType<typeof serializeSessionSummary>;
