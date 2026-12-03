import {
	boolean,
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

const nonEmptyString = string().trim().min(1);
const nonNegativeInteger = number().int().min(0);
const nonNegativeNumber = number().finite().min(0);
const rpeSchema = number().finite().min(1).max(10);
const weekdayArraySchema = nonNegativeInteger.max(6).array();

function normalizeParamString(value: unknown) {
	return typeof value === "string" ? value.trim() : value;
}

function integerQueryParam(options: {
	defaultValue?: number;
	max?: number;
	min?: number;
	optional?: boolean;
}) {
	const { defaultValue, max, min = 0, optional = false } = options;
	let schema = number().int().min(min);

	if (max !== undefined) {
		schema = schema.max(max);
	}

	if (optional) {
		return preprocess((value) => {
			const normalized = normalizeParamString(value);
			if (normalized === undefined || normalized === "") {
				return undefined;
			}
			if (typeof normalized === "string" && /^-?\d+$/.test(normalized)) {
				return Number.parseInt(normalized, 10);
			}
			return normalized;
		}, schema.optional());
	}

	return preprocess((value) => {
		const normalized = normalizeParamString(value);
		if (normalized === undefined || normalized === "") {
			return defaultValue;
		}
		if (typeof normalized === "string" && /^-?\d+$/.test(normalized)) {
			return Number.parseInt(normalized, 10);
		}
		return normalized;
	}, schema);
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
const optionalLookupTypeQueryParam = preprocess((value) => {
	const normalized = normalizeParamString(value);
	return normalized === "" ? undefined : normalized;
}, lookupTypeSchema.optional());
const timestampQueryParam = integerQueryParam({
	min: 0,
	optional: true,
});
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
	type: optionalLookupTypeQueryParam,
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
}).refine((value) => value.type !== undefined, {
	message: "Type is required",
	path: ["type"],
});

export const adminLookupDeleteQuerySchema = object({
	type: optionalLookupTypeQueryParam,
}).refine((value) => value.type !== undefined, {
	message: "Type is required",
	path: ["type"],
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
	cursor: integerQueryParam({
		min: 0,
		optional: true,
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
	cursor: integerQueryParam({
		min: 0,
		optional: true,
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

export const updateRoutineSchema = object({
	name: nonEmptyString.optional(),
	description: string().max(1_000).optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});

export const createRoutineDaySchema = object({
	routineId: nonEmptyString,
	description: nonEmptyString,
	weekdays: weekdayArraySchema.optional(),
});

export const updateRoutineDaySchema = object({
	description: nonEmptyString.optional(),
	weekdays: weekdayArraySchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});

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

export const updateSessionSchema = object({
	name: nonEmptyString.optional(),
	notes: string().max(5_000).optional(),
	impression: sessionImpressionSchema.optional(),
	startTime: sessionTimestampSchema.optional(),
	endTime: sessionTimestampSchema.optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});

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
	weekday: integerQueryParam({
		min: 0,
		max: 6,
		optional: true,
	}),
});

export const saveSessionAsRoutineSchema = object({
	routineName: string().trim().max(200).optional(),
	dayDescription: string().trim().max(200).optional(),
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
	numSets: number().int().min(1).max(20).optional(),
}).refine((value) => Boolean(value.sessionId || value.routineDayId), {
	message: "Either sessionId or routineDayId is required",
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

export const createSetSchema = object({
	setGroupId: nonEmptyString,
	exerciseId: nonEmptyString,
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
});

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
