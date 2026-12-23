import {
	boolean,
	discriminatedUnion,
	type infer as Infer,
	literal,
	number,
	object,
	preprocess,
	string,
	union,
} from "zod";
import {
	ExerciseForceEnum,
	ExerciseLevelEnum,
	ExerciseMechanicEnum,
} from "@/db/schema/exercises";
import { RoleEnum, ThemeEnum } from "@/db/schema/user-data";
import { SetGroupTypeEnum, SetTypeEnum } from "@/db/schema/workouts";
import { MAX_SETS_PER_ADD } from "@/lib/types";

const nonEmptyString = string().trim().min(1);
const nonNegativeInteger = number().int().min(0);
const nonNegativeNumber = number().finite().min(0);
const rpeSchema = number().finite().min(1).max(10);
const weekdayArraySchema = nonNegativeInteger.max(6).array();

function normalizeParamString(value: unknown) {
	return typeof value === "string" ? value.trim() : value;
}

function boundedInteger({ max, min = 0 }: { max?: number; min?: number }) {
	const schema = number().int().min(min);
	return max === undefined ? schema : schema.max(max);
}

/** Parses a query param string to an integer, substituting `missing` when absent or blank. */
function parseIntegerParam(value: unknown, missing: number | undefined) {
	const normalized = normalizeParamString(value);
	if (normalized === undefined || normalized === "") {
		return missing;
	}
	if (typeof normalized === "string" && /^-?\d+$/.test(normalized)) {
		return Number.parseInt(normalized, 10);
	}
	return normalized;
}

function integerQueryParam(options: {
	defaultValue: number;
	max?: number;
	min?: number;
}) {
	return preprocess(
		(value) => parseIntegerParam(value, options.defaultValue),
		boundedInteger(options),
	);
}

function optionalIntegerQueryParam(options: { max?: number; min?: number }) {
	return preprocess(
		(value) => parseIntegerParam(value, undefined),
		boundedInteger(options).optional(),
	);
}

function requireAtLeastOneField<T extends Record<string, unknown>>(value: T) {
	return Object.values(value).some((field) => field !== undefined);
}

const lookupTypeSchema = string()
	.trim()
	.pipe(
		union([
			literal("equipment"),
			literal("categories"),
			literal("muscleGroups"),
			literal("repetitionUnits"),
			literal("weightUnits"),
		]),
	);
const exerciseLevelSchema = string()
	.trim()
	.refine(
		(value) =>
			value === ExerciseLevelEnum.beginner ||
			value === ExerciseLevelEnum.intermediate ||
			value === ExerciseLevelEnum.expert,
	);
const exerciseForceSchema = string()
	.trim()
	.refine(
		(value) =>
			value === ExerciseForceEnum.push ||
			value === ExerciseForceEnum.pull ||
			value === ExerciseForceEnum.static,
	);
const exerciseMechanicSchema = string()
	.trim()
	.refine(
		(value) =>
			value === ExerciseMechanicEnum.compound ||
			value === ExerciseMechanicEnum.isolation,
	);
const trimmedStringQueryParam = preprocess((value) => {
	const normalized = normalizeParamString(value);
	return normalized === undefined ? "" : normalized;
}, string());
const optionalNonEmptyStringQueryParam = preprocess((value) => {
	const normalized = normalizeParamString(value);
	return normalized === "" ? undefined : normalized;
}, nonEmptyString.optional());
const optionalStringArrayQueryParam = preprocess((value) => {
	if (value === undefined) {
		return undefined;
	}
	return Array.isArray(value) ? value : [value];
}, nonEmptyString.array().optional());
const commaSeparatedIdListQueryParam = preprocess((value) => {
	if (value === undefined) {
		return [];
	}
	const rawValues = Array.isArray(value) ? value : [value];
	const ids = rawValues
		.flatMap((entry) =>
			typeof entry === "string" ? entry.split(",") : [entry],
		)
		.map((entry) => (typeof entry === "string" ? entry.trim() : entry))
		.filter((entry) => entry !== "");
	return Array.from(new Set(ids));
}, nonEmptyString.array().max(50));
const optionalExerciseLevelQueryParam = preprocess((value) => {
	const normalized = normalizeParamString(value);
	return normalized === "" ? undefined : normalized;
}, exerciseLevelSchema.optional());
const lookupTypeQueryParam = preprocess(
	(value) => {
		const normalized = normalizeParamString(value);
		return normalized === "" ? undefined : normalized;
	},
	string({
		error: (issue) =>
			issue.input === undefined ? "Type is required" : undefined,
	}).pipe(lookupTypeSchema),
);
const timestampQueryParam = optionalIntegerQueryParam({ min: 0 });
const trimmedStringArraySchema = nonEmptyString.array();
const sessionTimestampSchema = number().finite().or(nonEmptyString);
const sessionImpressionSchema = number().int().min(1).max(5);

export const adminUserRoleUpdateSchema = object({
	role: string()
		.trim()
		.pipe(
			string().refine(
				(value) => value === RoleEnum.USER || value === RoleEnum.ADMIN,
			),
		),
});

export const updateUserProfileSchema = object({
	theme: string()
		.trim()
		.refine(
			(value) =>
				value === ThemeEnum.light ||
				value === ThemeEnum.dark ||
				value === ThemeEnum.system,
		)
		.optional(),
	defaultRepetitionUnitId: nonEmptyString.optional(),
	defaultWeightUnitId: nonEmptyString.optional(),
	defaultGymId: nonEmptyString.nullable().optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});

export const adminLookupMutationSchema = object({
	type: lookupTypeSchema,
	name: nonEmptyString,
});

export const adminLookupListQuerySchema = object({
	type: lookupTypeQueryParam,
	page: integerQueryParam({
		defaultValue: 1,
		min: 1,
	}),
	pageSize: integerQueryParam({
		defaultValue: 10,
		min: 1,
		max: 100,
	}),
	search: trimmedStringQueryParam,
});

export const adminLookupDeleteQuerySchema = object({
	type: lookupTypeQueryParam,
});

export const adminUserListQuerySchema = object({
	page: integerQueryParam({
		defaultValue: 1,
		min: 1,
	}),
	pageSize: integerQueryParam({
		defaultValue: 10,
		min: 1,
		max: 100,
	}),
	search: trimmedStringQueryParam,
});

export const adminExerciseListQuerySchema = adminUserListQuerySchema;

export const createGymSchema = object({
	name: nonEmptyString,
	equipmentIds: nonEmptyString.array().optional(),
});

export const exercisesListQuerySchema = object({
	cursor: optionalIntegerQueryParam({
		min: 0,
	}),
	limit: integerQueryParam({
		defaultValue: 20,
		min: 1,
		max: 100,
	}),
	search: trimmedStringQueryParam,
	equipmentId: optionalNonEmptyStringQueryParam,
	equipmentIds: optionalStringArrayQueryParam,
	level: optionalExerciseLevelQueryParam,
	categoryId: optionalNonEmptyStringQueryParam,
	primaryMuscleId: optionalNonEmptyStringQueryParam,
});

export const exerciseSearchQuerySchema = object({
	q: trimmedStringQueryParam,
	equipmentIds: optionalStringArrayQueryParam,
	limit: integerQueryParam({
		defaultValue: 20,
		min: 1,
		max: 50,
	}),
});

export const similarExercisesQuerySchema = object({
	q: trimmedStringQueryParam,
	equipmentIds: optionalStringArrayQueryParam,
	primaryMuscleIds: optionalStringArrayQueryParam,
	exclude: optionalNonEmptyStringQueryParam,
	limit: integerQueryParam({
		defaultValue: 20,
		min: 1,
		max: 50,
	}),
});

export const lastPerformanceQuerySchema = object({
	exerciseIds: commaSeparatedIdListQueryParam,
	excludeSessionId: optionalNonEmptyStringQueryParam,
});

export const routineDaysListQuerySchema = object({
	search: trimmedStringQueryParam,
	limit: integerQueryParam({
		defaultValue: 10,
		min: 1,
		max: 50,
	}),
});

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

export const updateGymSchema = object({
	name: nonEmptyString.optional(),
	equipmentIds: nonEmptyString.array().optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});

export const createRoutineSchema = object({
	name: nonEmptyString,
	description: string().max(1_000).optional(),
});
export type CreateRoutineInput = Infer<typeof createRoutineSchema>;

export const updateRoutineSchema = object({
	name: nonEmptyString.optional(),
	description: string().max(1_000).optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateRoutineInput = Infer<typeof updateRoutineSchema>;

export const createRoutineDaySchema = object({
	routineId: nonEmptyString,
	description: nonEmptyString,
	weekdays: weekdayArraySchema.optional(),
});
export type CreateRoutineDayInput = Infer<typeof createRoutineDaySchema>;

export const updateRoutineDaySchema = object({
	description: nonEmptyString.optional(),
	weekdays: weekdayArraySchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateRoutineDayInput = Infer<typeof updateRoutineDaySchema>;

const baseExerciseMutationShape = {
	name: nonEmptyString,
	equipmentId: nonEmptyString.nullable().optional(),
	force: exerciseForceSchema.nullable().optional(),
	level: exerciseLevelSchema.optional(),
	mechanic: exerciseMechanicSchema.nullable().optional(),
	categoryId: nonEmptyString,
	primaryMuscleIds: trimmedStringArraySchema.optional(),
	secondaryMuscleIds: trimmedStringArraySchema.optional(),
	instructions: trimmedStringArraySchema.optional(),
};

export const createUserExerciseSchema = object({
	name: nonEmptyString,
	equipmentId: nonEmptyString.nullable().optional(),
	force: exerciseForceSchema.nullable().optional(),
	level: exerciseLevelSchema,
	mechanic: exerciseMechanicSchema.nullable().optional(),
	categoryId: nonEmptyString,
	primaryMuscleIds: trimmedStringArraySchema.min(1),
	secondaryMuscleIds: trimmedStringArraySchema.optional(),
	instructions: trimmedStringArraySchema.optional(),
});

export const updateUserExerciseSchema = object({
	name: nonEmptyString.optional(),
	equipmentId: nonEmptyString.nullable().optional(),
	force: exerciseForceSchema.nullable().optional(),
	level: exerciseLevelSchema.optional(),
	mechanic: exerciseMechanicSchema.nullable().optional(),
	categoryId: nonEmptyString.optional(),
	primaryMuscleIds: trimmedStringArraySchema.min(1).optional(),
	secondaryMuscleIds: trimmedStringArraySchema.optional(),
	instructions: trimmedStringArraySchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});

export const createAdminExerciseSchema = object({
	...baseExerciseMutationShape,
	imageUrls: trimmedStringArraySchema.optional(),
});

export const updateAdminExerciseSchema = object({
	name: nonEmptyString.optional(),
	equipmentId: nonEmptyString.nullable().optional(),
	force: exerciseForceSchema.nullable().optional(),
	level: exerciseLevelSchema.optional(),
	mechanic: exerciseMechanicSchema.nullable().optional(),
	categoryId: nonEmptyString.optional(),
	primaryMuscleIds: trimmedStringArraySchema.optional(),
	secondaryMuscleIds: trimmedStringArraySchema.optional(),
	instructions: trimmedStringArraySchema.optional(),
	imageUrls: trimmedStringArraySchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});

export const createSessionSchema = object({
	name: nonEmptyString.optional(),
	notes: string().max(5_000).optional(),
	startTime: sessionTimestampSchema.optional(),
	endTime: sessionTimestampSchema.optional(),
	impression: sessionImpressionSchema.optional(),
	templateId: nonEmptyString.optional(),
});
export type CreateSessionInput = Infer<typeof createSessionSchema>;

export const updateSessionSchema = object({
	name: nonEmptyString.optional(),
	notes: string().max(5_000).optional(),
	impression: sessionImpressionSchema.optional(),
	startTime: sessionTimestampSchema.optional(),
	endTime: sessionTimestampSchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateSessionInput = Infer<typeof updateSessionSchema>;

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
export type FinishSessionInput = Infer<typeof finishSessionSchema>;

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

export const todayWorkoutsQuerySchema = object({
	weekday: optionalIntegerQueryParam({
		min: 0,
		max: 6,
	}),
});

export const uploadDeleteQuerySchema = object({
	filename: optionalNonEmptyStringQueryParam,
}).refine((value) => value.filename !== undefined, {
	message: "Filename is required",
	path: ["filename"],
});

export const createSetGroupSchema = object({
	sessionId: nonEmptyString.optional(),
	routineDayId: nonEmptyString.optional(),
	type: string()
		.trim()
		.refine(
			(value) =>
				value === SetGroupTypeEnum.NORMAL ||
				value === SetGroupTypeEnum.SUPERSET,
		)
		.optional(),
	exerciseId: nonEmptyString,
	numSets: number().int().min(1).max(MAX_SETS_PER_ADD).optional(),
})
	.refine((value) => Boolean(value.sessionId || value.routineDayId), {
		message: "Either sessionId or routineDayId is required",
	})
	.refine((value) => !(value.sessionId && value.routineDayId), {
		message: "Only one of sessionId and routineDayId can be given",
	});

export const updateSetGroupSchema = object({
	type: string()
		.trim()
		.refine(
			(value) =>
				value === SetGroupTypeEnum.NORMAL ||
				value === SetGroupTypeEnum.SUPERSET,
		)
		.optional(),
	comment: string().max(1_000).optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateSetGroupInput = Infer<typeof updateSetGroupSchema>;

export const replaceExerciseSchema = object({
	exerciseId: nonEmptyString,
});

export const bulkEditSetGroupSchema = object({
	reps: nonNegativeInteger.optional(),
	weight: nonNegativeNumber.optional(),
	repetitionUnitId: nonEmptyString.optional(),
	weightUnitId: nonEmptyString.optional(),
	restTime: nonNegativeInteger.optional(),
	rpe: rpeSchema.nullable().optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type BulkEditSetGroupInput = Infer<typeof bulkEditSetGroupSchema>;

const setValuesShape = {
	type: string()
		.trim()
		.refine(
			(value) =>
				value === SetTypeEnum.NORMAL ||
				value === SetTypeEnum.WARMUP ||
				value === SetTypeEnum.DROPSET ||
				value === SetTypeEnum.FAILURE,
		)
		.optional(),
	reps: nonNegativeInteger.optional(),
	repetitionUnitId: nonEmptyString.optional(),
	weight: nonNegativeNumber.optional(),
	weightUnitId: nonEmptyString.optional(),
	restTime: nonNegativeInteger.optional(),
	rpe: rpeSchema.nullable().optional(),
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

export const updateSetSchema = object({
	type: string()
		.trim()
		.refine(
			(value) =>
				value === SetTypeEnum.NORMAL ||
				value === SetTypeEnum.WARMUP ||
				value === SetTypeEnum.DROPSET ||
				value === SetTypeEnum.FAILURE,
		)
		.optional(),
	reps: nonNegativeInteger.optional(),
	repetitionUnitId: nonEmptyString.optional(),
	weight: nonNegativeNumber.optional(),
	weightUnitId: nonEmptyString.optional(),
	restTime: nonNegativeInteger.optional(),
	rpe: rpeSchema.nullable().optional(),
	completed: boolean().optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateSetInput = Infer<typeof updateSetSchema>;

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
		type: union([
			literal(SetGroupTypeEnum.NORMAL),
			literal(SetGroupTypeEnum.SUPERSET),
		]),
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
export type RestoreSetInput = Infer<typeof restoreSetSchema>;

export const reorderSetGroupsSchema = object({
	setGroupIds: nonEmptyString.array().min(1),
});

export const reorderSetsSchema = object({
	setGroupId: nonEmptyString,
	setIds: nonEmptyString.array().min(1),
});

export const MAX_IMPORT_CONTENT_BYTES = 5 * 1024 * 1024;

export const exportQuerySchema = object({
	format: preprocess(
		(value) => {
			const normalized = normalizeParamString(value);
			return normalized === undefined || normalized === ""
				? "json"
				: normalized;
		},
		union([literal("json"), literal("csv")]),
	),
});

export const importDataSchema = object({
	format: union([literal("json"), literal("csv")]),
	content: string()
		.min(1, "Import content is required")
		.refine(
			(value) =>
				new TextEncoder().encode(value).byteLength <= MAX_IMPORT_CONTENT_BYTES,
			{
				message: "Import content exceeds maximum allowed size of 5MB",
			},
		),
});
