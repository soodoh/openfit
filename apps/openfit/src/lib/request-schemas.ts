import {
	type infer as Infer,
	literal,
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
import {
	integerQueryParam,
	nonEmptyString,
	normalizeParamString,
	optionalIntegerQueryParam,
	requireAtLeastOneField,
	trimmedStringQueryParam,
} from "@/lib/request-primitives";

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
const trimmedStringArraySchema = nonEmptyString.array();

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
export type CreateGymInput = Infer<typeof createGymSchema>;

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
export type UpdateGymInput = Infer<typeof updateGymSchema>;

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
