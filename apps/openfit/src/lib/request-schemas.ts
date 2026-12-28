import {
	type infer as Infer,
	literal,
	object,
	preprocess,
	string,
	union,
} from "zod";
import { ExerciseLevelEnum } from "@/db/schema/exercise-types";
import { RoleEnum, ThemeEnum } from "@/db/schema/user-data";
import {
	bodyWeightPairRule,
	bodyWeightRequestFields,
	isBodyWeightPair,
} from "@/lib/body-weight";
import {
	IMPORT_EMPTY_MESSAGE,
	IMPORT_TOO_LARGE_MESSAGE,
	MAX_IMPORT_CONTENT_BYTES,
} from "@/lib/import-limit";
import {
	integerQueryParam,
	nonEmptyString,
	normalizeParamString,
	optionalIntegerQueryParam,
	requireAtLeastOneField,
	trimmedEnum,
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
}, trimmedEnum(ExerciseLevelEnum).optional());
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
	...bodyWeightRequestFields,
})
	.refine(requireAtLeastOneField, {
		message: "At least one field must be provided",
	})
	.refine(isBodyWeightPair, bodyWeightPairRule);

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
	exclude: optionalNonEmptyStringQueryParam,
	unassistedVersionFor: union([
		literal("custom"),
		literal("shared"),
	]).optional(),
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

export const updateGymSchema = object({
	name: nonEmptyString.optional(),
	equipmentIds: nonEmptyString.array().optional(),
}).refine(requireAtLeastOneField, {
	message: "At least one field must be provided",
});
export type UpdateGymInput = Infer<typeof updateGymSchema>;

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
		.min(1, IMPORT_EMPTY_MESSAGE)
		.refine(
			(value) =>
				new TextEncoder().encode(value).byteLength <= MAX_IMPORT_CONTENT_BYTES,
			{
				message: IMPORT_TOO_LARGE_MESSAGE,
			},
		),
});
