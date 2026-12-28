import type { ExerciseLoadType } from "@/db/schema/exercise-types";
import { isDefaultRepetitionUnit, WEIGHT_UNIT } from "@/lib/units";

/** The reps of a most reps record, with the weight added for them if any. */
export function formatRepsRecord(
	{ reps, addedWeight }: { reps: number; addedWeight: number },
	unit: string,
): string {
	const label = `${reps} ${reps === 1 ? "rep" : "reps"}`;
	return addedWeight > 0 ? `${label} (+${addedWeight} ${unit})` : label;
}

/** How each load type words a logged weight and names its input. */
const LOAD_WORDING = {
	external: { label: "Weight", word: (weight) => weight },
	assisted: { label: "Assistance", word: (weight) => `${weight} assist` },
	bodyweight: { label: "Added weight", word: (weight) => `+${weight}` },
} as const satisfies Record<
	ExerciseLoadType,
	{ label: string; word: (weight: string) => string }
>;

/** A weight with its unit, saying what it means for the exercise's load type. */
export function formatLoad(
	weight: string,
	loadType: ExerciseLoadType | undefined,
): string {
	return LOAD_WORDING[loadType ?? "external"].word(weight);
}

/**
 * Whether a set's weight is the load being lifted. A hidden exercise has no load
 * type, and its sets are taken to be.
 */
export function isExternalLoad(
	loadType: ExerciseLoadType | undefined,
): boolean {
	return loadType === undefined || loadType === "external";
}

/** What a weight input is called. */
export function weightLabel(
	loadType: ExerciseLoadType | undefined,
): "Weight" | "Added weight" | "Assistance" {
	return LOAD_WORDING[loadType ?? "external"].label;
}

/**
 * A logged, previous or planned set in words, saying what its weight means for
 * the exercise's load type.
 */
export function formatSetText(
	set: {
		weight: number;
		reps: number;
		weightUnit?: string | null;
		repetitionUnit?: string | null;
	},
	loadType: ExerciseLoadType | undefined,
): string {
	const weightUnit = set.weightUnit?.trim() ?? "";
	const rawRepUnit = set.repetitionUnit?.trim() ?? "";
	const isDefaultRepUnit =
		rawRepUnit === "" || isDefaultRepetitionUnit(rawRepUnit);
	// In the "Body Weight" unit, a bodyweight set has nothing added.
	const isPlain =
		set.weight <= 0 ||
		(loadType === "bodyweight" && weightUnit === WEIGHT_UNIT.bodyWeight);

	if (isPlain) {
		const repUnitLabel = isDefaultRepUnit ? "reps" : rawRepUnit;
		return `${set.reps} ${repUnitLabel}`;
	}

	const weight = weightUnit ? `${set.weight} ${weightUnit}` : `${set.weight}`;
	const weightPart = formatLoad(weight, loadType);
	const repPart = isDefaultRepUnit
		? `${set.reps}`
		: `${set.reps} ${rawRepUnit}`;
	return `${weightPart} × ${repPart}`;
}
