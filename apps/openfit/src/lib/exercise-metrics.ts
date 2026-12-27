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

/** What a weight input is called. A hidden exercise has no load type. */
export function weightLabel(
	loadType: ExerciseLoadType | undefined,
): "Weight" | "Added weight" | "Assistance" {
	switch (loadType) {
		case "bodyweight":
			return "Added weight";
		case "assisted":
			return "Assistance";
		default:
			return "Weight";
	}
}

/**
 * A logged, previous or planned set in words, saying what its weight means for
 * the exercise's load type. A hidden exercise has none, and reads as external.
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
	const weightPart =
		loadType === "bodyweight"
			? `+${weight}`
			: loadType === "assisted"
				? `${weight} assist`
				: weight;
	const repPart = isDefaultRepUnit
		? `${set.reps}`
		: `${set.reps} ${rawRepUnit}`;
	return `${weightPart} × ${repPart}`;
}
