/**
 * The values a set's reps and weight can hold. The inputs and the server's
 * request schemas both take their limits from here.
 */
export const SET_VALUE_LIMITS = {
	/** Whole numbers only, held exactly. */
	reps: { min: 0, max: Number.MAX_SAFE_INTEGER, integer: true },
	weight: { min: 0, max: Number.MAX_VALUE, integer: false },
} as const;

export type SetInputField = keyof typeof SET_VALUE_LIMITS;

const WHOLE_NUMBER = /^\d+$/;
/** A decimal point or a decimal comma. */
const DECIMAL_NUMBER = /^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/;

/** The number typed into a reps or weight input, or `undefined` to reject it. */
export function parseSetInput(
	raw: string,
	field: SetInputField,
): number | undefined {
	const { min, max, integer } = SET_VALUE_LIMITS[field];
	const entry = raw.trim();
	if (!(integer ? WHOLE_NUMBER : DECIMAL_NUMBER).test(entry)) return undefined;
	const value = Number(entry.replace(",", "."));
	return value >= min && value <= max ? value : undefined;
}
