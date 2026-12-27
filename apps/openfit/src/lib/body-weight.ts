import { number, enum as zodEnum } from "zod";
import { parseSetInput } from "@/lib/set-input";
import { WEIGHT_UNIT, type WeightUnitName } from "@/lib/units";

/**
 * A body weight is above 0 and has its own unit. The value and the unit are
 * known together or not at all.
 */
export const BODY_WEIGHT_UNITS = [WEIGHT_UNIT.lb, WEIGHT_UNIT.kg] as const;

/** A body weight as it is saved: both `null` when unknown. */
export type BodyWeight = {
	bodyWeight: number | null;
	bodyWeightUnit: WeightUnitName | null;
};

export const NO_BODY_WEIGHT: BodyWeight = {
	bodyWeight: null,
	bodyWeightUnit: null,
};

/** A body weight as a form holds it. The value is as typed; blank means unknown. */
export type BodyWeightEntry = { value: string; unit: WeightUnitName };

export function isBodyWeightUnit(value: string): value is WeightUnitName {
	return value === WEIGHT_UNIT.lb || value === WEIGHT_UNIT.kg;
}

/**
 * What a body weight entry says: a weight, `null` for a blank one (unknown), or
 * `undefined` to reject it.
 */
export function parseBodyWeight(raw: string): number | null | undefined {
	if (raw.trim() === "") return null;
	// The same number formats as a set's weight, which may also be 0.
	const value = parseSetInput(raw, "weight");
	return value === 0 ? undefined : value;
}

/** Whether an entry differs, as typed, from the saved one. A blank one has no unit. */
export function bodyWeightEntryChanged(
	{ value, unit }: BodyWeightEntry,
	{ bodyWeight, bodyWeightUnit }: BodyWeight,
): boolean {
	return (
		value !== (bodyWeight?.toString() ?? "") ||
		(value !== "" && unit !== bodyWeightUnit)
	);
}

/** What to save for an entry, or `undefined` to reject it with `INVALID_BODY_WEIGHT`. */
export function readBodyWeightEntry({
	value,
	unit,
}: BodyWeightEntry): BodyWeight | undefined {
	const bodyWeight = parseBodyWeight(value);
	if (bodyWeight === undefined) return undefined;
	return bodyWeight === null
		? NO_BODY_WEIGHT
		: { bodyWeight, bodyWeightUnit: unit };
}

export const INVALID_BODY_WEIGHT =
	"Enter a body weight above 0, or leave it blank.";

/**
 * For a request's object schema, together with
 * `.refine(isBodyWeightPair, bodyWeightPairRule)`. Both absent leaves the body
 * weight out of the request, and both `null` clears it.
 */
export const bodyWeightRequestFields = {
	bodyWeight: number().positive().nullable().optional(),
	bodyWeightUnit: zodEnum(BODY_WEIGHT_UNITS).nullable().optional(),
};

export function isBodyWeightPair({
	bodyWeight,
	bodyWeightUnit,
}: Partial<BodyWeight>): boolean {
	if (bodyWeight === undefined || bodyWeightUnit === undefined) {
		return bodyWeight === bodyWeightUnit;
	}
	return (bodyWeight === null) === (bodyWeightUnit === null);
}

export const bodyWeightPairRule = {
	message: "Body weight and its unit must be set or cleared together",
	path: ["bodyWeight"],
};
