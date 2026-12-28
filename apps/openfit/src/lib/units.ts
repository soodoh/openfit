export const WEIGHT_UNIT = {
	lb: "lb",
	kg: "kg",
	bodyWeight: "Body Weight",
} as const;

export const REPETITION_UNIT = {
	repetitions: "Repetitions",
	seconds: "Seconds",
	minutes: "Minutes",
	miles: "Miles",
	kilometers: "Kilometers",
} as const;

/** Whether a repetition unit counts time, so its sets get the set timer. */
export function isTimeRepetitionUnit(name: string): boolean {
	return name === REPETITION_UNIT.seconds || name === REPETITION_UNIT.minutes;
}

/** Whether a repetition unit is the default one, which reads as plain "reps". */
export function isDefaultRepetitionUnit(name: string): boolean {
	const unit = name.toLowerCase();
	return unit === "reps" || unit === REPETITION_UNIT.repetitions.toLowerCase();
}

/** Seeded weight unit names in insertion order (`lb` first, the fallback default). */
export const WEIGHT_UNITS = [
	WEIGHT_UNIT.lb,
	WEIGHT_UNIT.kg,
	WEIGHT_UNIT.bodyWeight,
] as const;

/** Seeded repetition unit names in insertion order (`Repetitions` first, the fallback default). */
export const REPETITION_UNITS = [
	REPETITION_UNIT.repetitions,
	REPETITION_UNIT.seconds,
	REPETITION_UNIT.minutes,
	REPETITION_UNIT.miles,
	REPETITION_UNIT.kilometers,
] as const;

/** A measurable mass unit name (`"lb"` or `"kg"`). */
export type WeightUnitName = typeof WEIGHT_UNIT.lb | typeof WEIGHT_UNIT.kg;

/** Whether a weight unit measures mass, unlike "Body Weight". */
export function isMassUnit(name: string | null): name is WeightUnitName {
	return name === WEIGHT_UNIT.lb || name === WEIGHT_UNIT.kg;
}

/** Any weight unit name seeded by `db/seed.ts`. */
export type SeededWeightUnitName =
	WeightUnitName | typeof WEIGHT_UNIT.bodyWeight;

/** Any repetition unit name seeded by `db/seed.ts`. */
export type SeededRepetitionUnitName = (typeof REPETITION_UNITS)[number];
