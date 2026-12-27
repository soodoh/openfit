import { number, preprocess, string, enum as zodEnum } from "zod";

/**
 * Validation shared by `request-schemas.ts` and `contracts/`, which holds the
 * request schemas for exercises, sessions, set groups, sets, routines and
 * routine days.
 */

export const nonEmptyString = string().trim().min(1);
export const nonNegativeInteger = number().int().min(0);

export function normalizeParamString(value: unknown) {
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

export function integerQueryParam(options: {
	defaultValue: number;
	max?: number;
	min?: number;
}) {
	return preprocess(
		(value) => parseIntegerParam(value, options.defaultValue),
		boundedInteger(options),
	);
}

export function optionalIntegerQueryParam(options: {
	max?: number;
	min?: number;
}) {
	return preprocess(
		(value) => parseIntegerParam(value, undefined),
		boundedInteger(options).optional(),
	);
}

export function requireAtLeastOneField<T extends Record<string, unknown>>(
	value: T,
) {
	return Object.values(value).some((field) => field !== undefined);
}

export const trimmedStringQueryParam = preprocess((value) => {
	const normalized = normalizeParamString(value);
	return normalized === undefined ? "" : normalized;
}, string());

/**
 * One of `values`, ignoring surrounding whitespace. Unlike a trimmed string,
 * its input type is the exact values, so callers can't pass an unknown one.
 */
export function trimmedEnum<const T extends Record<string, string>>(values: T) {
	return preprocess(
		(value: T[keyof T]) => normalizeParamString(value),
		zodEnum(values),
	);
}
