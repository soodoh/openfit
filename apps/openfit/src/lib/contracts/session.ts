import {
	discriminatedUnion,
	type input as Input,
	literal,
	number,
	object,
	string,
} from "zod";
import type { WorkoutSession as WorkoutSessionRow } from "@/db/schema/workouts";
import {
	bodyWeightPairRule,
	bodyWeightRequestFields,
	isBodyWeightPair,
} from "@/lib/body-weight";
import {
	type LoadedSetGroup,
	serializeSetGroup,
} from "@/lib/contracts/set-group";
import {
	nonEmptyString,
	optionalIntegerQueryParam,
	requireAtLeastOneField,
} from "@/lib/request-primitives";
import { serializeTimestamp } from "@/lib/serialize-timestamp";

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
	/** Left out, the profile's is copied; `null` saves none. */
	...bodyWeightRequestFields,
}).refine(isBodyWeightPair, bodyWeightPairRule);
export type CreateSessionInput = Input<typeof createSessionSchema>;

export const updateSessionSchema = object({
	name: nonEmptyString.optional(),
	notes: string().max(5_000).optional(),
	/** Left out, the rating stays as it was; `null` clears it. */
	impression: sessionImpressionSchema.nullable().optional(),
	startTime: sessionTimestampSchema.optional(),
	endTime: sessionTimestampSchema.optional(),
	/** Left out, it stays as it was; `null` clears it. */
	...bodyWeightRequestFields,
})
	.refine(requireAtLeastOneField, {
		message: "At least one field must be provided",
	})
	.refine(isBodyWeightPair, bodyWeightPairRule);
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
	/**
	 * Saved on the session, and on a profile that has none. Left out, the
	 * session's stays as it was: finishing never clears it.
	 */
	bodyWeight: bodyWeightRequestFields.bodyWeight.unwrap().unwrap().optional(),
	bodyWeightUnit: bodyWeightRequestFields.bodyWeightUnit
		.unwrap()
		.unwrap()
		.optional(),
}).refine(isBodyWeightPair, bodyWeightPairRule);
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

/** A session as the data loaders return it, with its set groups in order. */
export type LoadedSession = WorkoutSessionRow & { setGroups: LoadedSetGroup[] };

/** A full session, as every session response but the date-range list returns it. */
export function serializeSession(session: LoadedSession) {
	return {
		id: session.id,
		userId: session.userId,
		name: session.name,
		notes: session.notes,
		impression: session.impression,
		startTime: serializeTimestamp(session.startTime),
		endTime: session.endTime ? serializeTimestamp(session.endTime) : null,
		templateId: session.templateId,
		bodyWeight: session.bodyWeight,
		bodyWeightUnit: session.bodyWeightUnit,
		createdAt: serializeTimestamp(session.createdAt),
		updatedAt: serializeTimestamp(session.updatedAt),
		setGroups: session.setGroups.map(serializeSetGroup),
	};
}
export type WorkoutSession = ReturnType<typeof serializeSession>;

/** A session as the date-range list returns it, for the Logs calendar. */
export function serializeSessionSummary(session: WorkoutSessionRow) {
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
